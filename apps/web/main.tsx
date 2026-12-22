import React, { useState, useRef } from "react";
import { createRoot } from "react-dom/client";
import { QueryClientProvider } from "@tanstack/react-query";
import {
  BrowserRouter,
  Link,
  NavLink,
  useLocation,
  useNavigate,
  Navigate,
} from "react-router-dom";
import { cache, api, money, useData, Data } from "./api";
import { Admin } from "./admin";
import { Purchase } from "./purchase";
import "./style.css";
export const field = (
  name: string,
  label: string,
  type = "text",
  value = "",
  required = true,
) => (
  <label key={name}>
    {label}
    <input
      name={name}
      type={type}
      required={required}
      defaultValue={value}
      minLength={type === "password" ? 12 : undefined}
    />
  </label>
);
export const values = (e: React.FormEvent<HTMLFormElement>) =>
  Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
export function App() {
  const { pathname } = useLocation(),
    go = useNavigate(),
    me = useData("me");
  const [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    lock = useRef(false);
  const [search, setSearch] = useState(""),
    [page, setPage] = useState(1);
  const user = me.data,
    admin = user?.role === "ADMIN",
    home = admin ? "/admin/orders" : "/menu";
  const menu = useData(
    user && pathname.startsWith("/menu")
      ? pathname === "/menu"
        ? "pizzas?q=" +
          encodeURIComponent(search) +
          "&page=" +
          page +
          "&limit=8"
        : "pizzas/" + pathname.split("/")[2]
      : "",
  );
  const cart = useData(user && !admin ? "cart" : "");
  const run = async (fn: () => Promise<any>, to?: string) => {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setError("");
    try {
      await fn();
      if (to === "/login") cache.clear();
      if (to) go(to);
      await cache.invalidateQueries();
    } catch (e: any) {
      setError(e.message);
      if (e.status === 401 && user) {
        cache.clear();
        go("/login");
      }
    } finally {
      lock.current = false;
      setBusy(false);
    }
  };
  const reg = pathname === "/register";
  const links = admin
    ? {
        "/admin/orders": "Заказы",
        "/admin/menu": "Меню",
        "/admin/users": "Клиенты",
        "/admin/promos": "Акции",
        "/admin/locations": "Точки",
        "/admin/reports": "Отчёты",
      }
    : { "/menu": "Меню", "/orders": "Мои заказы" };
  const props = { run, busy, pathname, cart: cart.data, user };
  if (me.isLoading) return <main>Загружаем…</main>;
  if (me.error && (me.error as any).status !== 401)
    return (
      <main>
        <Retry query={me} />
      </main>
    );
  if (!user && !["/login", "/register"].includes(pathname))
    return <Navigate to="/login" replace />;
  if (user && ["/", "/login", "/register"].includes(pathname))
    return <Navigate to={home} replace />;
  return (
    <>
      <header>
        <nav>
          <Link className="brand" to={home}>
            <span>✳</span> Корочка
          </Link>
          {user && (
            <>
              {Object.entries(links).map(([k, v]) => (
                <NavLink key={k} to={k}>
                  {v}
                </NavLink>
              ))}
              <NavLink to="/profile">{user.firstName}</NavLink>
              {!admin && (
                <Link className="btn" to="/cart">
                  Корзина ·{" "}
                  {cart.data?.items.reduce(
                    (s: number, p: Data) => s + p.quantity,
                    0,
                  ) || 0}
                </Link>
              )}
            </>
          )}
        </nav>
      </header>
      <main>
        {error && (
          <aside role="alert">
            {error} <button onClick={() => setError("")}>Закрыть</button>
          </aside>
        )}
        {!user ? (
          <section className="login">
            <div>
              <small>ПИЦЦЕРИЯ · МИНСК</small>
              <h1>{reg ? "Регистрация" : "Вход"}</h1>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const b = values(e);
                  run(async () => {
                    if (reg) await api("auth/register", "POST", b);
                    await api("auth/login", "POST", {
                      email: b.email,
                      password: b.password,
                    });
                    cache.clear();
                  }, "/");
                }}
              >
                {reg && (
                  <>
                    {field("firstName", "Имя")}
                    {field("lastName", "Фамилия")}
                  </>
                )}
                {field(
                  "email",
                  "Электронная почта",
                  "email",
                  reg ? "" : "user@pizza.test",
                )}
                {field("password", "Пароль · от 12 символов", "password")}
                <button disabled={busy}>
                  {reg ? "Создать аккаунт" : "Войти"}
                </button>
                <Link to={reg ? "/login" : "/register"}>
                  {reg ? "Уже есть аккаунт" : "Зарегистрироваться"}
                </Link>
              </form>
              <p>
                Демо · user@pizza.test или admin@pizza.test
                <br />
                Пароль указан в локальных настройках.
              </p>
            </div>
            <div className="poster">
              <h2>
                С пылу,
                <br />с жару.
              </h2>
              <img src="/slice.webp" alt="Пепперони" />
            </div>
          </section>
        ) : pathname === "/profile" ? (
          <div className="panel">
            <h1>Профиль</h1>
            <p>{user.email}</p>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const b = values(e);
                run(() => api("me", "PATCH", b));
              }}
            >
              {field("firstName", "Имя", "text", user.firstName)}
              {field("lastName", "Фамилия", "text", user.lastName)}
              <button>Сохранить</button>
            </form>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const b = values(e);
                run(() => api("me/password", "PUT", b), "/login");
              }}
            >
              {field("currentPassword", "Текущий пароль", "password")}
              {field("newPassword", "Новый пароль", "password")}
              <button>Сменить пароль</button>
            </form>
            <button
              onClick={() => run(() => api("auth/logout", "POST"), "/login")}
            >
              Выйти
            </button>
            {!admin && (
              <details>
                <summary>Удалить аккаунт</summary>
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    const b = values(e);
                    if (
                      confirm("Удалить аккаунт без возможности восстановления?")
                    )
                      run(() => api("me", "DELETE", b), "/login");
                  }}
                >
                  {field("password", "Подтвердите пароль", "password")}
                  <button>Удалить навсегда</button>
                </form>
              </details>
            )}
          </div>
        ) : admin ? (
          <Admin key={pathname} {...props} />
        ) : pathname.startsWith("/menu") ? (
          <>
            <div className="row">
              <h1>
                {pathname === "/menu" ? (
                  "Пицца"
                ) : (
                  <Link to="/menu">← Меню</Link>
                )}
              </h1>
              <input
                aria-label="Поиск пиццы"
                placeholder="Поиск по меню"
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                  go("/menu");
                }}
              />
            </div>
            <Retry query={menu} />
            {menu.data && (
              <>
                <div className={menu.data.items ? "grid" : "detail"}>
                  {(menu.data.items || [menu.data]).map((p: Data) => (
                    <article key={p.id}>
                      <Link to={"/menu/" + p.id}>
                        <img
                          alt={p.name}
                          src={"/api/v1/pizzas/" + p.id + "/image"}
                        />
                        <h2>{p.name}</h2>
                      </Link>
                      <p>{p.description}</p>
                      {!menu.data.items && (
                        <p>
                          Состав ·{" "}
                          {p.ingredients.map((i: Data) => i.name).join(", ")}
                        </p>
                      )}
                      <form
                        className="row"
                        onSubmit={(e) => {
                          e.preventDefault();
                          const quantity = +values(e).quantity;
                          run(() =>
                            api("cart/items", "POST", {
                              pizzaId: p.id,
                              quantity,
                            }),
                          );
                        }}
                      >
                        <strong>{money(p.priceMinor)}</strong>
                        <input
                          aria-label="Количество"
                          type="number"
                          defaultValue="1"
                          min="1"
                          max="99"
                          name="quantity"
                        />
                        <button disabled={busy}>Добавить</button>
                      </form>
                    </article>
                  ))}
                </div>
                <Pager data={menu.data} set={setPage} />
              </>
            )}
          </>
        ) : (
          <Purchase key={pathname} {...props} />
        )}
      </main>
    </>
  );
}
export function Pager({ data, set }: any) {
  return data?.total > data?.limit ? (
    <div className="row">
      <button disabled={data.page <= 1} onClick={() => set(data.page - 1)}>
        Назад
      </button>
      {data.page}
      <button
        disabled={data.page * data.limit >= data.total}
        onClick={() => set(data.page + 1)}
      >
        Далее
      </button>
    </div>
  ) : null;
}
export function Retry({ query }: any) {
  return query.isLoading ? (
    <p>Загружаем…</p>
  ) : query.error ? (
    <p>
      {query.error.message}{" "}
      <button onClick={() => query.refetch()}>Повторить</button>
    </p>
  ) : query.data?.items?.length === 0 ? (
    <p>Здесь пока пусто</p>
  ) : null;
}
createRoot(document.getElementById("root")!).render(
  <QueryClientProvider client={cache}>
    <BrowserRouter>
      <App />
    </BrowserRouter>
  </QueryClientProvider>,
);
