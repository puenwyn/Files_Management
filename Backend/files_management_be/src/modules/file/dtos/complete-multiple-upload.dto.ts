import { Type } from "class-transformer";
import { ArrayMinSize, IsArray, IsInt, IsString, Min, ValidateNested } from "class-validator";

class MultipartPartDTO {
    @IsInt()
    @Min(1)
    PartNumber!: number;

    @IsString()
    ETag!: string;
}

export class CompleteMultipartUploadDTO {
    @IsString()
    fileVersionId!: string;

    @IsArray()
    @ArrayMinSize(1)
    @ValidateNested({ each: true })
    @Type(() => MultipartPartDTO)
    parts!: MultipartPartDTO[];
}