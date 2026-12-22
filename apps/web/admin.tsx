import React, { useState } from "react";
import { api, money, useData, Data } from "./api";
import { values, field, Pager, Retry } from "./main";
import { Orders } from "./purchase";
function Reports() {
  const [month, change] = useState(
      new Date(Date.now() + 10800000).toISOString().slice(0, 7),
    ),
    [page, set] = useState(1);
  const top = useData("admin/reports/top-pizzas?month=" + month),
    avg = useData("admin/reports/customer-averages?page=" + page);
  return (
    <>
      <h1>Отчёты</h1>
      <section>
        <h2>Лидеры продаж</h2>
        <label>
          Месяц в Минске
          <input
            type="month"
            value={month}
            onChange={(e) => change(e.target.value)}
          />
        </label>
        <Retry query={top} />
        {top.data?.length === 0 && <p>Нет продаж</p>}
        <table>
          <thead>
            <tr>
              <th>Название</th>
              <th>Продано</th>
            </tr>
          </thead>
          <tbody>
            {top.data?.map((p: Data) => (
              <tr key={p.id}>
                <td>{p.name}</td>
                <td>{p.units} шт.</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
      <section>
        <h2>Средние чеки</h2>
        <p>
          Среднее по клиентам за всё время, без отмен. Здесь клиенты с тремя и
          более заказами и чеком не ниже этого ориентира.
        </p>
        <Retry query={avg} />
        <table>
          <thead>
            <tr>
              <th>Клиент</th>
              <th>Заказов</th>
              <th>Чек</th>
              <th>Ориентир</th>
            </tr>
          </thead>
          <tbody>
            {avg.data?.items.map((a: Data) => (
              <tr key={a.userId}>
                <td>{a.userId}</td>
                <td>{a.orderCount}</td>
                <td>{money(a.avgMinor)}</td>
                <td>{money(a.benchmarkMinor)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <Pager data={avg.data} set={set} />
      </section>
    </>
  );
}
export function Admin({ pathname, run, busy }: any) {
  const table = pathname.split("/")[2];
  const resource =
    "admin/" +
    (({ menu: "pizzas", promos: "promotions" } as Data)[table] || table);
  const menu = table === "menu",
    promo = table === "promos",
    users = table === "users";
  const [page, set] = useState(1),
    [search, find] = useState(""),
    [selected, select] = useState("");
  const list = useData(
      ["reports", "orders"].includes(table)
        ? ""
        : resource +
            "?page=" +
            page +
            (users ? "&q=" + encodeURIComponent(search) : ""),
    ),
    ingredients = useData(menu ? "admin/ingredients?limit=100" : "");
  if (table === "reports") return <Reports />;
  if (table === "orders") return <Orders path="admin/orders" admin run={run} />;
  const editor = (item: Data = {}) => {
    const pid = item.id,
      url = resource + (pid ? "/" + pid : "");
    return (
      <details key={pid || "new"}>
        <summary>
          {pid
            ? (item.name || item.code) +
              " · " +
              (item.state ||
                ((item.active ?? item.enabled) ? "Включено" : "Выключено"))
            : "＋ Создать"}
        </summary>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const b: Data = values(e);
            if (menu) {
              b.priceMinor = +b.priceMinor;
              b.description = b.description || null;
            } else if (promo) {
              b.percent = +b.percent;
              b.enabled = b.enabled === "1";
              for (const k of ["startsAt", "endsAt"])
                b[k] = new Date(b[k] + "Z").toISOString();
            } else b.active = b.active === "1";
            run(() => api(url, pid ? "PATCH" : "POST", b));
          }}
        >
          {promo ? (
            <>
              {field("code", "Код", "text", item.code)}
              {field("percent", "Скидка, %", "number", item.percent)}
              {field(
                "startsAt",
                "Начало UTC",
                "datetime-local",
                item.startsAt?.replace(" ", "T"),
              )}
              {field(
                "endsAt",
                "Конец UTC",
                "datetime-local",
                item.endsAt?.replace(" ", "T"),
              )}
            </>
          ) : (
            <>
              {field("name", "Название", "text", item.name)}
              {field(
                "description",
                "Описание",
                "text",
                item.description || "",
                !menu,
              )}
              {menu
                ? field(
                    "priceMinor",
                    "Цена в копейках",
                    "number",
                    item.priceMinor,
                  )
                : field("address", "Адрес", "text", item.address)}
            </>
          )}
          {menu ? (
            pid && (
              <label>
                Состояние
                <select name="state" defaultValue={item.state}>
                  <option value="DRAFT">Черновик</option>
                  <option value="ACTIVE">В продаже</option>
                  <option value="ARCHIVED">Архив</option>
                </select>
              </label>
            )
          ) : (
            <label>
              Доступность
              <select
                name={promo ? "enabled" : "active"}
                defaultValue={item.enabled ?? item.active ?? 1}
              >
                <option value="1">Включено</option>
                <option value="0">Выключено</option>
              </select>
            </label>
          )}
          <button disabled={busy}>Сохранить</button>
        </form>
        {menu && pid && (
          <>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const file = new FormData(e.currentTarget);
                run(() => api(url + "/image", "PUT", file));
              }}
            >
              <label>
                Изображение {item.imageKey ? "✓" : ""}
                <input
                  name="image"
                  type="file"
                  accept="image/png,image/webp,image/jpeg"
                  required
                />
              </label>
              <button>Загрузить</button>
            </form>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const ingredientIds = new FormData(e.currentTarget).getAll(
                  "part",
                );
                run(() => api(url + "/ingredients", "PUT", { ingredientIds }));
              }}
            >
              <fieldset>
                <legend>Состав</legend>
                {ingredients.data?.items.map((i: Data) => (
                  <label key={i.id}>
                    <input
                      type="checkbox"
                      name="part"
                      value={i.id}
                      defaultChecked={item.ingredients.some(
                        (x: Data) => x.id === i.id,
                      )}
                    />
                    {i.name}
                  </label>
                ))}
              </fieldset>
              <button>Сохранить состав</button>
            </form>
            <button
              className="light"
              onClick={() =>
                confirm("Удалить пиццу и фото?") &&
                run(() => api(url, "DELETE"))
              }
            >
              Удалить пиццу
            </button>
          </>
        )}
      </details>
    );
  };
  return (
    <>
      <h1>
        {
          {
            menu: "Меню",
            promos: "Акции",
            locations: "Точки",
            users: "Клиенты",
          }[table as string]
        }
      </h1>
      {users ? (
        <input
          placeholder="Имя или фамилия"
          aria-label="Поиск клиентов"
          onChange={(e) => {
            find(e.target.value);
            set(1);
          }}
        />
      ) : (
        editor()
      )}
      {menu && (
        <details>
          <summary>Ингредиенты</summary>
          <Retry query={ingredients} />
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const b = values(e);
              run(() => api("admin/ingredients", "POST", b));
            }}
          >
            {field("name", "Новый ингредиент")}
            <button>Добавить</button>
          </form>
          {ingredients.data?.items.map((i: Data) => (
            <button
              className="light"
              key={i.id}
              onClick={() =>
                run(() => api("admin/ingredients/" + i.id, "DELETE"))
              }
            >
              {i.name} ×
            </button>
          ))}
        </details>
      )}
      <Retry query={list} />
      {list.data?.items.map((i: Data) =>
        users ? (
          <button className="line" key={i.id} onClick={() => select(i.id)}>
            {i.firstName} {i.lastName} · {i.email}
          </button>
        ) : (
          editor(i)
        ),
      )}
      <Pager data={list.data} set={set} />
      {selected && (
        <Orders
          key={selected}
          path={"admin/users/" + selected + "/orders"}
          admin
          run={run}
        />
      )}
    </>
  );
}
