import { IsArray, IsInt, IsString, Min } from "class-validator";

export class MultipartPartUrlsDTO {
    @IsString()
    fileVersionId!: string;

    @IsArray()
    @IsInt({ each: true })
    @Min(1, { each: true })
    partNumbers!: number[];
}