import { Injectable, NotFoundException } from "@nestjs/common";
import { AbortMultipartUploadCommand, CompleteMultipartUploadCommand, CreateMultipartUploadCommand, GetObjectCommand, HeadBucketCommand, HeadObjectCommand, PutObjectCommand, S3Client, UploadPartCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { AppConfigService } from "src/config/app_config.service";
import { Readable } from "node:stream";

@Injectable()
export class StorageService {
    private readonly s3Client: S3Client;

    constructor(
        private readonly configService: AppConfigService,
    ) {
        this.s3Client = new S3Client({
            endpoint: this.configService.MINIO_ENDPOINT,
            region: "us-east-1",
            credentials: {
                accessKeyId: this.configService.MINIO_ROOT_USER,
                secretAccessKey: this.configService.MINIO_ROOT_PASSWORD,
            },
            forcePathStyle: true,
        });
    }

    async healthCheck() {
        try {
            await this.s3Client.send(
                new HeadBucketCommand({
                    Bucket: this.configService.MINIO_BUCKET,
                }),
            );

            return {
                status: "ok",
                service: "minio",
                bucket: this.configService.MINIO_BUCKET,
            };
        } catch (error) {
            console.error("MINIO HEALTH CHECK ERROR:", error);

            return {
                status: "error",
                service: "minio",
                bucket: this.configService.MINIO_BUCKET,
                message: error instanceof Error
                    ? error.message
                    : String(error),
            };
        }
    }

    async generateUploadUrl(
        objectKey: string,
        mimeType: string,
    ) {
        const command = new PutObjectCommand({
            Bucket: this.configService.MINIO_BUCKET,
            Key: objectKey,
            ContentType: mimeType,
        });

        const url = await getSignedUrl(
            this.s3Client,
            command,
            {
                expiresIn: 60,
            },
        );

        return {
            url,
            objectKey,
            expiresIn: 60,
        };
    }

    async checkObject(objectKey: string) {
        try {
            const result = await this.s3Client.send(
                new HeadObjectCommand({
                    Bucket: this.configService.MINIO_BUCKET,
                    Key: objectKey
                }),
            );
            return {
                exists: true,
                size: result.ContentLength ?? 0,
                contentType: result.ContentType ?? null,
            };
        } catch (error) {
            return {
                exists: false,
                size: 0,
                contentType: null,
            };
        }
    }

    async createMultipartUpload(objectKey: string, mimeType: string) {
        const command = new CreateMultipartUploadCommand({
            Bucket: this.configService.MINIO_BUCKET,
            Key: objectKey,
            ContentType: mimeType,
        });

        const result = await this.s3Client.send(command);

        if (!result.UploadId) {
            throw new Error("Failed to initialize multipart upload");
        }

        return {
            uploadId: result.UploadId,
            objectKey,
        };
    }

    async generatePartUploadUrl(objectKey: string, uploadId: string, partNumber: number) {
        const command = new UploadPartCommand({
            Bucket: this.configService.MINIO_BUCKET,
            Key: objectKey,
            UploadId: uploadId,
            PartNumber: partNumber,
        });

        const url = await getSignedUrl(this.s3Client, command, {
            expiresIn: 3600,
        });

        return {
            partNumber,
            url,
        };
    }

    async completeMultipartUpload(objectKey: string, uploadId: string, parts: { ETag: string; PartNumber: number }[]) {
        const command = new CompleteMultipartUploadCommand({
            Bucket: this.configService.MINIO_BUCKET,
            Key: objectKey,
            UploadId: uploadId,
            MultipartUpload: {
                Parts: parts,
            },
        });
        return this.s3Client.send(command);
    }

    async abortMultipartUpload(objectKey: string, uploadId: string) {
        const command = new AbortMultipartUploadCommand({
            Bucket: this.configService.MINIO_BUCKET,
            Key: objectKey,
            UploadId: uploadId,
        });

        return this.s3Client.send(command);
    }

    async generatePreviewURL(objectKey: string) {
        const command = new GetObjectCommand({
            Bucket: this.configService.MINIO_BUCKET,
            Key: objectKey,
        });

        const url = await getSignedUrl(
            this.s3Client,
            command,
            {
                expiresIn: 300,
            },
        );

        return {
            url,
            expiresIn: 300,
        };
    }

    async generateDownloadURL(objectKey: string, fileName: string) {
        const command = new GetObjectCommand({
            Bucket: this.configService.MINIO_BUCKET,
            Key: objectKey,
            ResponseContentDisposition: `attachment; filename="${encodeURIComponent(fileName)}"`
        });

        const url = await getSignedUrl(
            this.s3Client,
            command,
            {
                expiresIn: 300,
            },
        );

        return {
            url,
            expiresIn: 300,
        };
    }

    async getObjectStream(objectKey: string): Promise<Readable> {
        const result = await this.s3Client.send(
            new GetObjectCommand({
                Bucket: this.configService.MINIO_BUCKET,
                Key: objectKey,
            }),
        );

        if (!result.Body) {
            throw new NotFoundException("File not found in storage");
        }

        return result.Body as Readable;
    }
}