import { Injectable } from "@nestjs/common";
import { InjectQueue } from "@nestjs/bullmq";
import { Queue } from "bullmq";

@Injectable()
export class VirusScanQueue {
    constructor(
        @InjectQueue("virus-scan")
        private readonly queue: Queue,
    ) { }

    async addScanJob(fileVersionId: string, objectKey: string) {
        await this.queue.add(
            "scan-file",
            { fileVersionId, objectKey },
            {
                attempts: 3,
                backoff: {
                    type: "exponential",
                    delay: 5000,
                },
                removeOnComplete: 100,
                removeOnFail: false,
            },
        );
    }
}