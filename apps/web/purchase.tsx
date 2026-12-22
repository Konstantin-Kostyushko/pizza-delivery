import React, { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { api, Data, money, useData } from "./api";
import { field, values, Pager, Retry } from "./main";
import { next, steps } from "../../packages/contracts";
const labels: Record<string, string> = {
  NEW: "Новый",
  CONFIRMED: "Подтверждён",
  PREPARING: "Готовится",
  READY_FOR_PICKUP: "Можно забирать",
  OUT_FOR_DELIVERY: "В пути",
  COMPLETED: "Завершён",
  CANCELLED: "Отменён",
};
export function Order({ order: o, admin, run }: any) {
  return (
    <section className="panel">
      <h2>Заказ № {o.id.slice(0, 8)}</h2>
      <strong>
        {labels[o.status]} · {money(o.totalMinor)}
      </strong>
      <p>
        {o.address || o.locationSnapshot || "Доставка"} ·{" "}
        {o.paymentMethod === "CASH" ? "Наличные" : "Карта при получении"}
      </p>
      <p>{o.comment}</p>
      {o.items?.map((i: Data) => (
        <p key={i.pizzaId}>
          {i.nameSnapshot} × {i.quantity} · {money(i.unitMinor * i.quantity)}
        </p>
      ))}
      {o.discountMinor > 0 && <p>Скидка {money(o.discountMinor)}</p>}
      {o.status !== "CANCELLED" && (
        <ol>
          {steps(o.fulfillment).map((s) => (
            <li className={s === o.status ? "current" : ""} key={s}>
              {labels[s]}{" "}
              {o.history?.some((h: Data) => h.toStatus === s) && "✓"}
            </li>
          ))}
        </ol>
      )}
      {admin &&
        next(o.fulfillment, o.status).map((status) => (
          <button
            key={status}
            onClick={() =>
              run(() =>
                api("admin/orders/" + o.id + "/status", "PATCH", {
                  expectedStatus: o.status,
                  status,
                }),
              )
            }
          >
            {labels[status]}
          </button>
        ))}
    </section>
  );
}
export function Orders({ path, admin, run }: any) {
  const [page, set] = useState(1),
    [filter, filterBy] = useState(admin ? "active" : ""),
    [selected, select] = useState("");
  const list = useData(
    path +
      "?page=" +
      page +
      (filter === "active"
        ? "&activeOnly=true"
        : filter
          ? "&status=" + filter
          : ""),
    admin,
  );
  const detail = useData(selected ? "admin/orders/" + selected : "", true);
  return (
    <>
      <h1>Заказы</h1>
      {admin && (
        <select
          aria-label="Статус"
          value={filter}
          onChange={(e) => {
            filterBy(e.target.value);
            set(1);
          }}
        >
          <option value="active">Активные</option>
          <option value="">Все</option>
          {Object.entries(labels).map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </select>
      )}
      {selected && (
        <>
          <Retry query={detail} />
          {detail.data && <Order order={detail.data} admin run={run} />}
        </>
      )}
      <Retry query={list} />
      {list.data?.items.map((o: Data) => (
        <button
          className="line"
          key={o.id}
          onClick={() =>
            admin ? select(o.id) : location.assign("/orders/" + o.id)
          }
        >
          <b>№ {o.id.slice(0, 8)}</b>
          {o.createdAt} UTC · {labels[o.status]}{" "}
          <strong>{money(o.totalMinor)}</strong>
        </button>
      ))}
      <Pager data={list.data} set={set} />
    </>
  );
}
export function Purchase({ cart: c, pathname: path, run, busy, user }: any) {
  const [pickup, choose] = useState(false),
    [search, find] = useState("");
  const loc = useData(
      pickup ? "locations?q=" + encodeURIComponent(search) : "",
    ),
    order = useData(path.startsWith("/orders/") ? path.slice(1) : "", true);
  const go = useNavigate(),
    cart = useData("cart");
  if (path === "/orders") return <Orders path="orders" />;
  if (path.startsWith("/orders/"))
    return (
      <>
        <Retry query={order} />
        {order.data && <Order order={order.data} />}
      </>
    );
  if (!c) return <Retry query={cart} />;
  if (!c.items.length)
    return (
      <section className="panel">
        <h2>Корзина пуста</h2>
        <Link to="/menu">Выбрать пиццу</Link>
      </section>
    );
  const checkout = path === "/checkout";
  return (
    <section className="panel">
      <h1>{checkout ? "Оформление" : "Корзина"}</h1>
      {c.items.map((p: Data) => {
        const update = (quantity: number) =>
          run(() =>
            api(
              "cart/items/" + p.pizzaId,
              quantity ? "PATCH" : "DELETE",
              quantity ? { quantity } : undefined,
            ),
          );
        return (
          <div className="row" key={p.pizzaId}>
            <b>
              {p.name} {p.state !== "ACTIVE" && " · Недоступна"}
            </b>
            {!checkout && (
              <button onClick={() => update(p.quantity - 1)}>−</button>
            )}
            <span>
              {p.quantity}
              {checkout ? " шт." : ""}
            </span>
            {!checkout && (
              <button
                disabled={p.quantity === 99}
                onClick={() => update(p.quantity + 1)}
              >
                +
              </button>
            )}
            <span>{money(p.priceMinor * p.quantity)}</span>
            {!checkout && (
              <button className="light" onClick={() => update(0)}>
                Удалить
              </button>
            )}
          </div>
        );
      })}
      {!checkout && (
        <>
          <button
            className="light"
            onClick={() => run(() => api("cart", "DELETE"))}
          >
            Очистить корзину
          </button>
          {c.promoCode ? (
            <button onClick={() => run(() => api("cart/promo", "DELETE"))}>
              Убрать {c.promoCode}
            </button>
          ) : (
            <form
              className="row"
              onSubmit={(e) => {
                e.preventDefault();
                const b = values(e);
                run(() => api("cart/promo", "PUT", b));
              }}
            >
              {field("code", "Промокод")}
              <button>Применить</button>
            </form>
          )}
        </>
      )}
      <p>
        {c.invalidPromo
          ? "Промокод недействителен"
          : "Скидка · " + money(c.discountMinor)}
      </p>
      <h2>Итого · {money(c.totalMinor)}</h2>
      {!checkout ? (
        <button
          disabled={
            c.invalidPromo || c.items.some((p: Data) => p.state !== "ACTIVE")
          }
          onClick={() => go("/checkout")}
        >
          Оформить заказ
        </button>
      ) : (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const b = {
              ...values(e),
              fulfillment: pickup ? "PICKUP" : "DELIVERY",
              cartVersion: c.version,
              expectedTotalMinor: c.totalMinor,
            };
            const storage = "order-" + user.id + "-" + c.version;
            const key = sessionStorage.getItem(storage) || crypto.randomUUID();
            sessionStorage.setItem(storage, key);
            run(async () => {
              try {
                const result = await api("orders", "POST", b, key);
                sessionStorage.removeItem(storage);
                go("/orders/" + result.id);
              } catch (err: any) {
                if (err.status < 500) {
                  sessionStorage.removeItem(storage);
                  await cart.refetch();
                }
                throw err;
              }
            });
          }}
        >
          <label>
            Способ получения
            <select
              value={pickup ? "pickup" : "delivery"}
              onChange={(e) => choose(e.target.value === "pickup")}
            >
              <option value="delivery">Доставка</option>
              <option value="pickup">Самовывоз</option>
            </select>
          </label>
          {pickup ? (
            <>
              <input
                aria-label="Поиск точки"
                placeholder="Поиск точки"
                onChange={(e) => find(e.target.value)}
              />
              <Retry query={loc} />
              <label>
                Пункт самовывоза
                <select name="locationId" required>
                  {loc.data?.items.map((l: Data) => (
                    <option key={l.id} value={l.id}>
                      {l.address} · {l.description}
                    </option>
                  ))}
                </select>
              </label>
            </>
          ) : (
            field("address", "Адрес доставки")
          )}
          <label>
            Оплата при получении
            <select name="paymentMethod">
              <option value="CASH">Наличными</option>
              <option value="CARD_ON_RECEIPT">Картой</option>
            </select>
          </label>
          {field("comment", "Комментарий", "text", "", false)}
          <button disabled={busy}>Подтвердить заказ</button>
        </form>
      )}
    </section>
  );
}
