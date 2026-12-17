import React, { useState, useEffect } from "react";
import { createRoot } from "react-dom/client";
import "./style.css";
import AuthForm from "./components/AuthForm.jsx";
import FoodForm from "./components/FoodForm.jsx";
import FoodCard from "./components/FoodCard.jsx";
import RequestList from "./components/RequestList.jsx";
import AdminPanel from "./components/AdminPanel.jsx";

function App() {
  const [token, setToken] = useState(sessionStorage.getItem("token") || "");
  const [user, setUser] = useState(null);
  const [register, setRegister] = useState(false);
  const [food, setFood] = useState([]);
  const [requests, setRequests] = useState([]);
  const [users, setUsers] = useState([]);
  const [message, setMessage] = useState("");
  const [search, setSearch] = useState("");
  const [edit, setEdit] = useState(null);

  function logout() {
    sessionStorage.removeItem("token");
    setToken("");
    setUser(null);
    setFood([]);
    setRequests([]);
    setUsers([]);
    setSearch("");
    setEdit(null);
    setMessage("");
  }

  async function api(url, method = "GET", body) {
    const headers = { Authorization: "Bearer " + token };
    if (body && !(body instanceof FormData)) {
      headers["Content-Type"] = "application/json";
    }
    const r = await fetch("/api" + url, {
      method,
      headers,
      body:
        body instanceof FormData
          ? body
          : body
            ? JSON.stringify(body)
            : undefined,
    });
    if (r.status === 401 && url !== "/auth/login") {
      logout();
      throw Error("Session expired. Please log in again.");
    }
    const data = await r.json();
    if (!r.ok) throw Error(data.message);
    return data;
  }

  async function refresh() {
    setFood(await api("/food?search=" + encodeURIComponent(search)));
    setRequests(await api("/requests/my"));
    if (user?.role === "Admin") {
      setUsers(await api("/admin/users"));
    }
  }

  async function run(fn) {
    try {
      setMessage("");
      await fn();
    } catch (e) {
      setMessage(e.message);
    }
  }

  useEffect(() => {
    if (token) run(async () => setUser(await api("/auth/me")));
  }, [token]);

  useEffect(() => {
    if (user) run(refresh);
  }, [user, search]);

  function submit(e, fn) {
    e.preventDefault();
    const form = e.currentTarget;
    const data = Object.fromEntries(new FormData(form));
    run(() => fn(data, form));
  }

  async function handleAuth(data) {
    if (register) {
      await api("/auth/register", "POST", data);
      setRegister(false);
      setMessage("Account created. Please log in.");
    } else {
      const result = await api("/auth/login", "POST", data);
      sessionStorage.setItem("token", result.token);
      setToken(result.token);
      setUser(result.user);
    }
  }

  async function handleSaveFood(data, form) {
    await api(
      "/food" + (edit ? "/" + edit.id : ""),
      edit ? "PUT" : "POST",
      data,
    );
    setEdit(null);
    form.reset();
    await refresh();
    setMessage("Listing saved");
  }

  async function handleRequestFood(listingId, data) {
    await api("/requests", "POST", { listingId, ...data });
    await refresh();
    setMessage("Request submitted");
  }

  function handleUploadImage(id, file, data, maxBytes) {
    run(async () => {
      if (file && file.size > maxBytes) {
        throw Error("Image must be under 2 MB");
      }
      await api("/food/" + id + "/image", "POST", data);
      await refresh();
    });
  }

  function handleCloseListing(id) {
    run(async () => {
      await api("/food/" + id, "DELETE");
      await refresh();
    });
  }

  function handleUpdateRequestStatus(id, status) {
    run(async () => {
      await api("/requests/" + id + "/status", "PUT", { status });
      await refresh();
    });
  }

  function handleDownloadReport() {
    run(async () => {
      const r = await fetch("/api/reports/donations", {
        headers: { Authorization: "Bearer " + token },
      });
      if (r.status === 401) {
        logout();
        throw Error("Session expired. Please log in again.");
      }
      if (!r.ok) throw Error("Report failed");
      const url = URL.createObjectURL(await r.blob());
      const a = document.createElement("a");
      a.href = url;
      a.download = "donations.csv";
      a.click();
      URL.revokeObjectURL(url);
    });
  }

  return (
    <>
      <header>
        <strong>FoodRescue</strong>
        <span>Share food. Reduce waste.</span>
        {user && <button onClick={logout}>Logout</button>}
      </header>
      <main>
        {message && (
          <p className="notice" role="status">
            {message}
          </p>
        )}
        {!user ? (
          <AuthForm
            register={register}
            onToggleRegister={() => setRegister(!register)}
            onAuth={handleAuth}
            onSubmit={submit}
          />
        ) : (
          <>
            <h1>{user.role} dashboard</h1>
            <p>Welcome, {user.name}</p>
            {user.role === "Donor" && (
              <FoodForm
                edit={edit}
                onSave={handleSaveFood}
                onCancel={() => setEdit(null)}
                onSubmit={submit}
              />
            )}
            <h2>Food listings</h2>
            <input
              placeholder="Search food or location"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            <div className="grid">
              {food.map((f) => (
                <FoodCard
                  key={f.id}
                  item={f}
                  role={user.role}
                  onEdit={setEdit}
                  onRequest={handleRequestFood}
                  onUploadImage={handleUploadImage}
                  onClose={handleCloseListing}
                  onSubmit={submit}
                />
              ))}
            </div>
            {!food.length && <p>No food listings found.</p>}
            <RequestList
              requests={requests}
              role={user.role}
              onUpdateStatus={handleUpdateRequestStatus}
            />
            {user.role === "Admin" && (
              <AdminPanel
                users={users}
                onDownloadReport={handleDownloadReport}
              />
            )}
          </>
        )}
      </main>
      <footer>
        Academic prototype — verify food safety before collection.
      </footer>
    </>
  );
}

createRoot(document.getElementById("root")).render(<App />);
