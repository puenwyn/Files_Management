
import {
    BadRequestException,
    ForbiddenException,
    Injectable,
    NotFoundException,
} from "@nestjs/common";

import {
    PermissionType,
    Prisma,
    ScanStatus,
    UploadType,
} from "@prisma/client";

import { StorageService } from "src/infrastructure/storage/storage.service";
import { AntivirusService } from "src/infrastructure/antivirus/antivirus.service";
import { ACLService } from "src/modules/acl/acl.service";
import { DriveService } from "src/modules/drive/drive.service";
import { FolderService } from "src/modules/folder/folder.service";
import { PrismaService } from "src/prisma/prisma.service";

import { CreateFileUploadDTO } from "../dtos/create-file-upload.dto";
import { CompleteFileUploadDTO } from "../dtos/complete-file-upload.dto";
import { MultipartPartUrlsDTO } from "../dtos/multiple-part-urls.dto";
import { CompleteMultipartUploadDTO } from "../dtos/complete-multiple-upload.dto";
import { AbortMultipartUploadDTO } from "../dtos/abort-multiple-upload.dto";

import { UPLOAD_CONFIG } from "../constant/upload.constant";

@Injectable()
export class FileUploadService {
    constructor(
        private readonly prisma: PrismaService,
        private readonly storageService: StorageService,
        private readonly driveService: DriveService,
        private readonly folderService: FolderService,
        private readonly aclService: ACLService,
        private readonly antivirusService: AntivirusService,
    ) { }

    // ==============================
    // DRIVE HELPERS
    // ==============================

    private async getDriveIdFromFolder(
        folderId: string,
        tx: Prisma.TransactionClient = this.prisma,
    ): Promise<string> {
        const folder = await tx.folder.findUnique({
            where: { id: folderId },
            select: {
                driveId: true,
                parentFolderId: true,
            },
        });

        if (!folder) {
            throw new NotFoundException("Folder not found!");
        }

        if (folder.driveId) {
            return folder.driveId;
        }

        if (!folder.parentFolderId) {
            throw new BadRequestException(
                "Cannot determine the Drive containing this folder!",
            );
        }

        return this.getDriveIdFromFolder(folder.parentFolderId, tx);
    }

    private async getFileDriveId(
        fileId: string,
        tx: Prisma.TransactionClient = this.prisma,
    ): Promise<string> {
        const file = await tx.file.findUnique({
            where: { id: fileId },
            select: {
                driveId: true,
                folderId: true,
            },
        });

        if (!file) {
            throw new NotFoundException("File not found!");
        }

        if (file.driveId) {
            return file.driveId;
        }

        if (file.folderId) {
            return this.getDriveIdFromFolder(file.folderId, tx);
        }

        throw new BadRequestException("File has no valid location!");
    }

    // ==============================
    // FILE UPLOAD INITIALIZATION
    // ==============================

    async createUpload(userId: string, dto: CreateFileUploadDTO) {
        const { driveId, parentFolderId, files } = dto;

        if (!driveId && !parentFolderId) {
            throw new BadRequestException(
                "Either driveId or parentFolderId must be provided!",
            );
        }

        if (driveId && parentFolderId) {
            throw new BadRequestException(
                "Provide either driveId or parentFolderId, not both!",
            );
        }

        if (!files.length) {
            throw new BadRequestException("No files provided!");
        }

        if (driveId) {
            await this.driveService.checkDriveOwnership(driveId, userId);
        }

        if (parentFolderId) {
            const parent = await this.prisma.folder.findUnique({
                where: { id: parentFolderId },
            });

            if (!parent) {
                throw new NotFoundException("Parent folder not found!");
            }

            await this.folderService.checkFolderAccess(
                parentFolderId,
                userId,
                PermissionType.EDIT,
            );
        }

        const createdUploads = await this.prisma.$transaction(
            async (tx) => {
                const uploads: {
                    label: string;
                    fileId: string;
                    fileVersionId: string;
                    objectKey: string;
                    mimeType: string;
                    size: number;
                }[] = [];

                for (const file of files) {
                    const existingFile = await tx.file.findFirst({
                        where: {
                            name: file.name,
                            extension: file.extension,
                            driveId: driveId ?? null,
                            folderId: parentFolderId ?? null,
                        },
                    });

                    let fileRecord = existingFile;

                    if (!fileRecord) {
                        fileRecord = await tx.file.create({
                            data: {
                                name: file.name,
                                extension: file.extension,
                                size: BigInt(file.size),
                                driveId: driveId ?? null,
                                folderId: parentFolderId ?? null,
                            },
                        });

                        await this.aclService.createACL(tx, {
                            userId,
                            fileId: fileRecord.id,
                            permissionType: PermissionType.SHARE,
                            isOwner: true,
                        });
                    }

                    const latestVersion = await tx.fileVersion.findFirst({
                        where: { fileId: fileRecord.id },
                        orderBy: { versionNumber: "desc" },
                    });

                    const versionNumber =
                        (latestVersion?.versionNumber ?? 0) + 1;

                    let blob = await tx.physicalBlob.findUnique({
                        where: { sha256: file.sha256 },
                    });

                    if (!blob) {
                        blob = await tx.physicalBlob.create({
                            data: {
                                sha256: file.sha256,
                                relPath: `uploads/${file.sha256}.${file.extension}`,
                                sizeBytes: BigInt(file.size),
                                refCount: 0,
                            },
                        });
                    }

                    const fileVersion = await tx.fileVersion.create({
                        data: {
                            fileId: fileRecord.id,
                            blobId: blob.id,
                            versionNumber,
                            mimeType: file.mimeType,
                            size: BigInt(file.size),
                            isUploaded: false,
                            uploadType: UploadType.SINGLE,
                        },
                    });

                    await tx.file.update({
                        where: { id: fileRecord.id },
                        data: {
                            size: BigInt(file.size),
                            latestVersionId: fileVersion.id,
                        },
                    });

                    uploads.push({
                        label: file.label,
                        fileId: fileRecord.id,
                        fileVersionId: fileVersion.id,
                        objectKey: blob.relPath,
                        mimeType: file.mimeType,
                        size: file.size,
                    });
                }

                return uploads;
            },
        );

        // Generate upload URL based on file size.
        const uploads = await Promise.all(
            createdUploads.map(async (item) => {
                const isMultipart =
                    item.size >= UPLOAD_CONFIG.MULTIPART_THRESHOLD;

                // SINGLE PUT
                if (!isMultipart) {
                    const uploadUrl =
                        await this.storageService.generateUploadUrl(
                            item.objectKey,
                            item.mimeType,
                        );

                    return {
                        label: item.label,
                        fileId: item.fileId,
                        fileVersionId: item.fileVersionId,
                        uploadType: UploadType.SINGLE,
                        url: uploadUrl.url,
                        objectKey: item.objectKey,
                        expiresIn: uploadUrl.expiresIn,
                    };
                }

                // MULTIPART
                const totalParts = Math.ceil(
                    item.size / UPLOAD_CONFIG.PART_SIZE,
                );

                if (totalParts > UPLOAD_CONFIG.MAX_PARTS) {
                    throw new BadRequestException(
                        "File exceeds the maximum number of multipart parts!",
                    );
                }

                const multipart =
                    await this.storageService.createMultipartUpload(
                        item.objectKey,
                        item.mimeType,
                    );

                try {
                    await this.prisma.fileVersion.update({
                        where: { id: item.fileVersionId },
                        data: {
                            uploadType: UploadType.MULTIPART,
                            uploadId: multipart.uploadId,
                        },
                    });
                } catch (error) {
                    await this.storageService.abortMultipartUpload(
                        item.objectKey,
                        multipart.uploadId,
                    );
                    throw error;
                }

                return {
                    label: item.label,
                    fileId: item.fileId,
                    fileVersionId: item.fileVersionId,
                    uploadType: UploadType.MULTIPART,
                    uploadId: multipart.uploadId,
                    objectKey: item.objectKey,
                    partSize: UPLOAD_CONFIG.PART_SIZE,
                    totalParts,
                    expiresIn: UPLOAD_CONFIG.URL_EXPIRES_IN,
                };
            }),
        );

        return {
            message: "Upload initialized successfully!",
            uploads,
        };
    }

    // ==============================
    // MULTIPART: GENERATE PART URLS
    // ==============================

    async getMultipartPartUrls(
        userId: string,
        dto: MultipartPartUrlsDTO,
    ) {
        const { fileVersionId, partNumbers } = dto;

        const fileVersion = await this.prisma.fileVersion.findUnique({
            where: { id: fileVersionId },
            include: {
                file: {
                    include: {
                        acls: {
                            where: { userId },
                        },
                    },
                },
                blob: true,
            },
        });

        if (!fileVersion) {
            throw new NotFoundException("File version not found!");
        }

        if (!fileVersion.file.acls.length) {
            throw new ForbiddenException("You don't have permission!");
        }

        if (
            fileVersion.uploadType !== UploadType.MULTIPART ||
            !fileVersion.uploadId
        ) {
            throw new BadRequestException("Invalid Multipart session!");
        }

        if (fileVersion.isUploaded) {
            throw new BadRequestException("File has already been uploaded!");
        }

        const totalParts = Math.ceil(
            Number(fileVersion.size) / UPLOAD_CONFIG.PART_SIZE,
        );

        const uniquePartNumbers = [...new Set(partNumbers)];

        if (
            !uniquePartNumbers.length ||
            uniquePartNumbers.some(
                (partNumber) =>
                    partNumber < 1 ||
                    partNumber > totalParts,
            )
        ) {
            throw new BadRequestException("Invalid part numbers!");
        }

        const parts = await Promise.all(
            uniquePartNumbers.map(async (partNumber) => {
                const result =
                    await this.storageService.generatePartUploadUrl(
                        fileVersion.blob.relPath,
                        fileVersion.uploadId!,
                        partNumber,
                    );

                return {
                    partNumber,
                    url: result.url,
                };
            }),
        );

        return {
            fileVersionId,
            uploadId: fileVersion.uploadId,
            parts,
            expiresIn: UPLOAD_CONFIG.URL_EXPIRES_IN,
        };
    }

    // ==============================
    // COMMON UPLOAD COMPLETION
    // ==============================

    async completeUpload(
        userId: string,
        dto: CompleteFileUploadDTO,
    ) {
        const fileVersion = await this.prisma.fileVersion.findUnique({
            where: { id: dto.fileVersionId },
            include: {
                file: {
                    include: {
                        acls: {
                            where: { userId },
                        },
                    },
                },
                blob: true,
            },
        });

        if (!fileVersion) {
            throw new NotFoundException("File version not found!");
        }

        if (!fileVersion.file.acls.length) {
            throw new ForbiddenException("You don't have permission!");
        }

        if (fileVersion.isUploaded) {
            return {
                message: "File upload already completed!",
                fileVersionId: fileVersion.id,
                isUploaded: true,
            };
        }

        const objectKey = fileVersion.blob.relPath;

        const object = await this.storageService.checkObject(objectKey);

        if (!object.exists) {
            throw new NotFoundException(
                "Uploaded file was not found in storage!",
            );
        }

        if (object.size !== Number(fileVersion.size)) {
            throw new BadRequestException(
                "Uploaded file size does not match!",
            );
        }

        const scanResult = await this.antivirusService.scanFile(
            fileVersion.id,
            objectKey,
        );

        if (scanResult.status !== ScanStatus.VALID) {
            throw new BadRequestException(
                "File failed antivirus scan!",
            );
        }

        const updatedVersion = await this.prisma.$transaction(
            async (tx) => {
                const currentVersion = await tx.fileVersion.findUnique({
                    where: { id: fileVersion.id },
                    select: {
                        id: true,
                        isUploaded: true,
                        size: true,
                        fileId: true,
                    },
                });

                if (!currentVersion) {
                    throw new NotFoundException(
                        "File version not found!",
                    );
                }

                // Prevent duplicate storage accounting.
                if (currentVersion.isUploaded) {
                    return currentVersion;
                }

                const previousVersion = await tx.fileVersion.findFirst({
                    where: {
                        fileId: currentVersion.fileId,
                        isUploaded: true,
                        versionNumber: {
                            lt: fileVersion.versionNumber,
                        },
                    },
                    orderBy: {
                        versionNumber: "desc",
                    },
                    select: {
                        size: true,
                    },
                });

                const driveId = await this.getFileDriveId(
                    fileVersion.fileId,
                    tx,
                );

                const delta =
                    currentVersion.size -
                    (previousVersion?.size ?? 0n);

                const updated = await tx.fileVersion.update({
                    where: { id: currentVersion.id },
                    data: { isUploaded: true },
                });

                await tx.physicalBlob.update({
                    where: { id: fileVersion.blobId },
                    data: {
                        refCount: {
                            increment: 1,
                        },
                    },
                });

                await this.driveService.updateStorageUsage(
                    tx,
                    driveId,
                    delta,
                );

                return updated;
            },
        );

        return {
            message: "File upload completed successfully!",
            fileVersionId: updatedVersion.id,
            isUploaded: updatedVersion.isUploaded,
        };
    }

    // ==============================
    // MULTIPART: COMPLETE
    // ==============================

    async completeMultipartUpload(
        userId: string,
        dto: CompleteMultipartUploadDTO,
    ) {
        const fileVersion = await this.prisma.fileVersion.findUnique({
            where: { id: dto.fileVersionId },
            include: {
                file: {
                    include: {
                        acls: {
                            where: { userId },
                        },
                    },
                },
                blob: true,
            },
        });

        if (!fileVersion) {
            throw new NotFoundException("File version not found!");
        }

        if (!fileVersion.file.acls.length) {
            throw new ForbiddenException("You don't have permission!");
        }

        if (fileVersion.isUploaded) {
            return {
                message: "File upload already completed!",
                fileVersionId: fileVersion.id,
                isUploaded: true,
            };
        }

        if (
            fileVersion.uploadType !== UploadType.MULTIPART ||
            !fileVersion.uploadId
        ) {
            throw new BadRequestException(
                "Invalid Multipart session!",
            );
        }

        const totalParts = Math.ceil(
            Number(fileVersion.size) / UPLOAD_CONFIG.PART_SIZE,
        );

        const parts = [...dto.parts].sort(
            (a, b) => a.PartNumber - b.PartNumber,
        );

        if (
            parts.length !== totalParts ||
            parts.some(
                (part, index) =>
                    part.PartNumber !== index + 1 ||
                    !part.ETag,
            )
        ) {
            throw new BadRequestException(
                "Multipart parts are incomplete or invalid!",
            );
        }

        // Ask MinIO to assemble all uploaded parts.
        await this.storageService.completeMultipartUpload(
            fileVersion.blob.relPath,
            fileVersion.uploadId,
            parts,
        );

        // MinIO has completed the multipart session.
        // Clear uploadId before scanning so a scan retry
        // does not attempt to complete the same session again.
        await this.prisma.fileVersion.update({
            where: { id: fileVersion.id },
            data: { uploadId: null },
        });

        // Reuse common object validation and antivirus flow.
        return this.completeUpload(userId, {
            fileVersionId: fileVersion.id,
        });
    }

    // ==============================
    // MULTIPART: ABORT
    // ==============================

    async abortMultipartUpload(
        userId: string,
        dto: AbortMultipartUploadDTO,
    ) {
        const fileVersion = await this.prisma.fileVersion.findUnique({
            where: { id: dto.fileVersionId },
            include: {
                file: {
                    include: {
                        acls: {
                            where: { userId },
                        },
                    },
                },
                blob: true,
            },
        });

        if (!fileVersion) {
            throw new NotFoundException("File version not found!");
        }

        if (!fileVersion.file.acls.length) {
            throw new ForbiddenException("You don't have permission!");
        }

        if (
            fileVersion.uploadType !== UploadType.MULTIPART ||
            !fileVersion.uploadId
        ) {
            throw new BadRequestException(
                "No active Multipart session!",
            );
        }

        if (fileVersion.isUploaded) {
            throw new BadRequestException(
                "File upload has already completed!",
            );
        }

        await this.storageService.abortMultipartUpload(
            fileVersion.blob.relPath,
            fileVersion.uploadId,
        );

        await this.prisma.fileVersion.update({
            where: { id: fileVersion.id },
            data: {
                uploadId: null,
            },
        });

        return {
            message: "Multipart upload aborted successfully!",
            fileVersionId: fileVersion.id,
        };
    }
}
