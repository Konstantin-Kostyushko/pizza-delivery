CREATE TABLE IF NOT EXISTS deliveries (
 createdAt datetime default CURRENT_TIMESTAMP,
 updatedAt datetime default CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
 eventId char(36),channel varchar(20),recipientId char(36),status varchar(20),attempts int default 0,sentAt datetime,primary key(eventId,channel,recipientId)
);
CREATE TABLE IF NOT EXISTS logs (
 createdAt datetime default CURRENT_TIMESTAMP,
 updatedAt datetime default CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
 id char(36) primary key,traceId char(36),payload text
);
CREATE TABLE IF NOT EXISTS outbox (
 createdAt datetime default CURRENT_TIMESTAMP,
 updatedAt datetime default CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
 eventId char(36) primary key,type varchar(80),payload text,publishedAt datetime,attempts int default 0,nextAttemptAt datetime
);
CREATE TABLE IF NOT EXISTS inbox (
 createdAt datetime default CURRENT_TIMESTAMP,
 updatedAt datetime default CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
 consumer varchar(40),eventId char(36),processedAt datetime,primary key(consumer,eventId)
);
