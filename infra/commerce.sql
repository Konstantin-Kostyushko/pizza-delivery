CREATE TABLE IF NOT EXISTS pizzas (
 createdAt datetime default CURRENT_TIMESTAMP,
 updatedAt datetime default CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
 id char(36) primary key,name varchar(120),description text,priceMinor bigint not null check(priceMinor between 1 and 1000000),imageKey varchar(100) unique,state varchar(15),version int default 1,lastOrderedAt datetime
);
CREATE TABLE IF NOT EXISTS ingredients (
 createdAt datetime default CURRENT_TIMESTAMP,
 updatedAt datetime default CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
 id char(36) primary key,name varchar(120) unique
);
CREATE TABLE IF NOT EXISTS pizza_ingredients (
 createdAt datetime default CURRENT_TIMESTAMP,
 updatedAt datetime default CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
 pizzaId char(36),ingredientId char(36),primary key(pizzaId,ingredientId),foreign key(pizzaId) references pizzas(id),foreign key(ingredientId) references ingredients(id)
);
CREATE TABLE IF NOT EXISTS locations (
 createdAt datetime default CURRENT_TIMESTAMP,
 updatedAt datetime default CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
 id char(36) primary key,name varchar(120),address text,description text,active int,version int default 1
);
CREATE TABLE IF NOT EXISTS promotions (
 createdAt datetime default CURRENT_TIMESTAMP,
 updatedAt datetime default CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
 id char(36) primary key,code varchar(32) unique,percent int check(percent between 1 and 100),startsAt datetime,endsAt datetime,enabled int,check(startsAt<endsAt)
);
CREATE TABLE IF NOT EXISTS carts (
 createdAt datetime default CURRENT_TIMESTAMP,
 updatedAt datetime default CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
 userId char(36) primary key,version int default 1,promoId char(36),blockedAt datetime,foreign key(promoId) references promotions(id)
);
CREATE TABLE IF NOT EXISTS cart_items (
 createdAt datetime default CURRENT_TIMESTAMP,
 updatedAt datetime default CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
 userId char(36),pizzaId char(36),quantity int check(quantity between 1 and 99),primary key(userId,pizzaId),foreign key(userId) references carts(userId),foreign key(pizzaId) references pizzas(id)
);
CREATE TABLE IF NOT EXISTS orders (
 createdAt datetime default CURRENT_TIMESTAMP,
 updatedAt datetime default CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
 id char(36) primary key,userId char(36),status varchar(32),fulfillment varchar(20),address text,locationId char(36),locationSnapshot text,paymentMethod varchar(32),comment text,subtotalMinor bigint,discountMinor bigint,totalMinor bigint check(totalMinor>=0),promoCode varchar(32)
);
CREATE TABLE IF NOT EXISTS order_items (
 createdAt datetime default CURRENT_TIMESTAMP,
 updatedAt datetime default CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
 orderId char(36),pizzaId char(36),nameSnapshot varchar(120),unitMinor bigint,quantity int,primary key(orderId,pizzaId),foreign key(orderId) references orders(id),foreign key(pizzaId) references pizzas(id)
);
CREATE TABLE IF NOT EXISTS order_history (
 createdAt datetime default CURRENT_TIMESTAMP,
 updatedAt datetime default CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
 id char(36) primary key,orderId char(36),fromStatus varchar(32),toStatus varchar(32),actorId char(36),foreign key(orderId) references orders(id)
);
CREATE TABLE IF NOT EXISTS idempotency (
 createdAt datetime default CURRENT_TIMESTAMP,
 updatedAt datetime default CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
 userId char(36),requestKey varchar(100),requestHash char(64),orderId char(36),responseJson text,expiresAt datetime,primary key(userId,requestKey)
);
CREATE TABLE IF NOT EXISTS file_jobs (
 createdAt datetime default CURRENT_TIMESTAMP,
 updatedAt datetime default CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
 id char(36) primary key,pizzaId char(36) unique,originalKey varchar(100),stagedKey varchar(100),phase varchar(20),lastError text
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
CREATE INDEX archived ON pizzas(state,lastOrderedAt,createdAt);
CREATE INDEX customers ON orders(userId,createdAt);
CREATE INDEX stages ON orders(status,createdAt);
CREATE INDEX recent ON orders(createdAt,id);
