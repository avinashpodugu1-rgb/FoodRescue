import React from "react";

export default function AdminPanel({ users, onDownloadReport }) {
  return (
    <section>
      <h2>Users</h2>
      {users.map((u) => (
        <p key={u.id}>
          {u.name} · {u.email} · {u.role}
        </p>
      ))}
      <button onClick={onDownloadReport}>Download CSV report</button>
    </section>
  );
}
