import { z } from "zod";

export const downloadFileResponseSchema = z.object({
    fileId: z.string(),
    fileName: z.string(),
    downloadUrl: z.string(),
    expiresIn: z.number(),
});

export type DownloadFileResponse = z.infer<
    typeof downloadFileResponseSchema
>;