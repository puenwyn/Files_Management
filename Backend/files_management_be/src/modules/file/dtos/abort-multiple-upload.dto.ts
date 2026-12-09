import { IsString } from "class-validator";

export class AbortMultipartUploadDTO {
    @IsString()
    fileVersionId!: string;
}