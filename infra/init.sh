#!/bin/sh
set -eu
case "$DB_PASSWORD" in *[!a-zA-Z0-9_-]*) exit 1;; esac
for db in identity commerce notifications; do
mysql -uroot -p"$MYSQL_ROOT_PASSWORD" <<SQL
CREATE DATABASE IF NOT EXISTS $db;
CREATE USER IF NOT EXISTS '$db'@'%' IDENTIFIED BY '$DB_PASSWORD';
GRANT ALL ON $db.* TO '$db'@'%';
SQL
done
