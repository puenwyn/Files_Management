import { Processor, WorkerHost } from "@nestjs/bullmq";
import { Job } from "bullmq";
import { AntivirusService } from "../../antivirus/antivirus.service";

interface VirusScanJob {
    fileVersionId: string;
    objectKey: string;
}

@Processor("virus-scan", {
    concurrency: 1,
})
export class VirusScanProcessor extends WorkerHost {
    constructor(
        private readonly antivirusService: AntivirusService,
    ) {
        super();
    }

    async process(job: Job<VirusScanJob>) {
        const { fileVersionId, objectKey } = job.data;

        await this.antivirusService.scanFile(fileVersionId, objectKey);
    }
}