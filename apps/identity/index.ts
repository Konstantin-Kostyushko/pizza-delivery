import { tx, id, hash, insert, date, event, local } from "../db";
import { check, RequestData } from "../../packages/contracts";
import { page, dbError } from "../common";
import argon from "argon2";
const fields = "id,email,firstName,lastName,role";
export async function identity({
  path,
  body: b,
  token,
  method,
  traceId,
  user,
  query,
}: RequestData): Promise<any> {
  return tx("identity", async (q) => {
    if (path === "ready") return q("select 1");
    if (path === "auth/register") {
      const uid = id();
      await insert(q, "users", {
        id: uid,
        email: b.email,
        firstName: b.firstName,
        lastName: b.lastName,
        passwordHash: await argon.hash(b.password),
        role: "USER",
      });
      await event(q, "identity.registered.v1", { userId: uid }, traceId);
      await event(
        q,
        "private.welcome.v1",
        { userId: uid, email: b.email },
        traceId,
      );
      return { id: uid };
    }
    if (path === "auth/login") {
      const [u] = await q(
        "SELECT * FROM users WHERE email=? AND deletedAt IS NULL FOR UPDATE",
        b.email,
      );
      check(
        u && (await argon.verify(u.passwordHash, b.password)),
        401,
        "Неверная почта или пароль",
      );
      const token = id() + id();
      await insert(q, "sessions", {
        id: id(),
        userId: u.id,
        tokenHash: hash(token),
        expiresAt: date(Date.now() + 86400000),
      });
      return {
        token,
        profile: (
          await q("select " + fields + " from users where id=?", u.id)
        )[0],
      };
    }
    if (path === "session") {
      const [s] = await q(
        "select u.id,u.role from sessions s join users u on u.id=s.userId where tokenHash=? and revokedAt is null and deletedAt is null and expiresAt>?",
        hash(token || ""),
        date(),
      );
      check(s, 401, "Войдите в аккаунт");
      return s;
    }
    if (path === "admin/users") {
      const like = "%" + (query.q || "") + "%";
      return page(
        q,
        query,
        "users where role='USER' and deletedAt is null and (firstName like ? or lastName like ?)",
        [like, like],
        fields,
      );
    }
    const uid = user!.id;
    if (path === "auth/logout") {
      await q(
        "update sessions set revokedAt=? where tokenHash=?",
        date(),
        hash(token!),
      );
      return;
    }
    const [u] = await q(
      "select * from users where id=? and deletedAt is null FOR UPDATE",
      uid,
    );
    check(u, 401);
    if (method === "PATCH")
      await q(
        "update users set firstName=?,lastName=? where id=?",
        b.firstName,
        b.lastName,
        uid,
      );
    if (method === "DELETE" || method === "PUT") {
      check(
        await argon.verify(u.passwordHash, b.password || b.currentPassword),
        403,
        "Неверный пароль",
      );
      await q("update sessions set revokedAt=? where userId=?", date(), uid);
      if (method === "PUT")
        await q(
          "update users set passwordHash=? where id=?",
          await argon.hash(b.newPassword),
          uid,
        );
      else {
        await q(
          "update users set deletedAt=?,email=null,passwordHash=null,firstName=null,lastName=null where id=?",
          date(),
          uid,
        );
        await q(
          "delete from outbox where type='private.welcome.v1' and payload like ?",
          "%" + uid + "%",
        );
        await event(q, "identity.deleted.v1", { userId: uid }, traceId);
        await event(
          q,
          "private.goodbye.v1",
          { userId: uid, email: u.email },
          traceId,
        );
      }
      return;
    }
    return (await q("select " + fields + " from users where id=?", uid))[0];
  }).catch(dbError);
}
