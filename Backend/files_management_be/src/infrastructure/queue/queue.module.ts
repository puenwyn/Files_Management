import { Module } from "@nestjs/common";
import { BullModule } from "@nestjs/bullmq";
import { AntivirusModule } from "../antivirus/antivirus.module";
import { VirusScanProcessor } from "./virus-scan/virus-scan.processer";
import { VirusScanQueue } from "./virus-scan/virus-scan.queue";

@Module({
    imports: [
        BullModule.forRoot({
            connection: {
                host: process.env.REDIS_HOST || "localhost",
                port: Number(process.env.REDIS_PORT || 6379),
            },
        }),
        BullModule.registerQueue({
            name: "virus-scan",
        }),
        AntivirusModule
    ],
    providers: [VirusScanProcessor, VirusScanQueue],
    exports: [VirusScanQueue],
})
export class QueueModule { }