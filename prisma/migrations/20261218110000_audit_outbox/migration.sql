CREATE TABLE `AuditOutbox` (
    `id` CHAR(36) NOT NULL,
    `adminId` CHAR(36) NOT NULL,
    `listingId` CHAR(36) NOT NULL,
    `action` VARCHAR(24) NOT NULL,
    `previousStatus` ENUM('DRAFT','PENDING_REVIEW','PUBLISHED','REJECTED','SOLD','RENTED','CLOSED','HIDDEN') NOT NULL,
    `newStatus` ENUM('DRAFT','PENDING_REVIEW','PUBLISHED','REJECTED','SOLD','RENTED','CLOSED','HIDDEN') NOT NULL,
    `reason` VARCHAR(1000) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    INDEX `AuditOutbox_createdAt_id_idx` (`createdAt`, `id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
