CREATE TABLE IF NOT EXISTS users (
 createdAt datetime default CURRENT_TIMESTAMP,
 updatedAt datetime default CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
 id char(36) primary key,email varchar(254) unique,passwordHash text,firstName varchar(80),lastName varchar(80),role varchar(10),deletedAt datetime
);
CREATE TABLE IF NOT EXISTS sessions (
 createdAt datetime default CURRENT_TIMESTAMP,
 updatedAt datetime default CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
 id char(36) primary key,userId char(36),tokenHash char(64) unique,expiresAt datetime,revokedAt datetime,foreign key(userId) references users(id)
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
