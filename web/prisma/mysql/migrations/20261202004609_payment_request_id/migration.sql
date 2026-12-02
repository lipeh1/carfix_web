-- 历史流水保留空值，新收款使用请求标识
ALTER TABLE `payments` ADD COLUMN `request_id` VARCHAR(191) NULL;

-- 仅同一张结算单内的同一请求去重
CREATE UNIQUE INDEX `payments_settlement_id_request_id_key` ON `payments`(`settlement_id`, `request_id`);
