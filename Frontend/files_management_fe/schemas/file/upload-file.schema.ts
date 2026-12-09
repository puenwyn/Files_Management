import { z } from "zod";

export const uploadFileMetadataSchema = z.object({
    label: z.string().uuid(),
    name: z.string().max(100),
    extension: z.string().max(10),
    size: z.number().int().nonnegative(),
    mimeType: z.string().max(100),
    sha256: z.string().max(100),
});

export const createFileUploadSchema = z.object({
    driveId: z.string().uuid().nullable().optional(),
    parentFolderId: z.string().uuid().nullable().optional(),
    files: z.array(uploadFileMetadataSchema),
});

const uploadItemBaseSchema = z.object({
    label: z.string().uuid(),
    fileId: z.string().uuid(),
    fileVersionId: z.string().uuid(),
    objectKey: z.string(),
});

export const singleUploadItemResponseSchema = uploadItemBaseSchema.extend({
    uploadType: z.literal("SINGLE"),
    url: z.string().url(),
    expiresIn: z.number(),
});

export const multipartUploadItemResponseSchema = uploadItemBaseSchema.extend({
    uploadType: z.literal("MULTIPART"),
    uploadId: z.string(),
    partSize: z.number().positive(),
    totalParts: z.number().int().positive(),
    expiresIn: z.number(),
});

export const uploadItemResponseSchema = z.discriminatedUnion("uploadType", [
    singleUploadItemResponseSchema,
    multipartUploadItemResponseSchema,
]);

export const uploadResponseSchema = z.object({
    message: z.string(),
    uploads: z.array(uploadItemResponseSchema),
});

export const completeFileUploadSchema = z.object({
    fileVersionId: z.string().uuid(),
});

export const completeFileUploadResponseSchema = z.object({
    message: z.string(),
    fileVersionId: z.string().uuid(),
    isUploaded: z.boolean(),
});

export const multipartPartUrlsSchema = z.object({
    fileVersionId: z.string().uuid(),
    partNumbers: z.array(z.number().int().positive()).min(1),
});

export const multipartPartUrlItemSchema = z.object({
    partNumber: z.number().int().positive(),
    url: z.string().url(),
});

export const multipartPartUrlsResponseSchema = z.object({
    fileVersionId: z.string().uuid(),
    parts: z.array(multipartPartUrlItemSchema),
});

export const completeMultipartUploadSchema = z.object({
    fileVersionId: z.string().uuid(),
    parts: z.array(
        z.object({
            PartNumber: z.number().int().positive(),
            ETag: z.string().min(1),
        })
    ).min(1),
});

export const abortMultipartUploadSchema = z.object({
    fileVersionId: z.string().uuid(),
});