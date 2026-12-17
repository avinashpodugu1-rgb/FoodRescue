import React from "react";

export default function RequestList({ requests, role, onUpdateStatus }) {
  return (
    <section>
      <h2>Donation requests</h2>
      {requests.map((r) => (
        <div className="request" key={r.id}>
          <span>
            {r.foodName} · {r.requestedQuantity} servings · <b>{r.status}</b>
            {r.recipientName && ` · Requested by ${r.recipientName}`}
            {r.location && ` · ${r.location}`}
            {r.availableUntil &&
              ` · Until ${new Date(r.availableUntil).toLocaleString()}`}
          </span>
          {role === "Donor" && r.status === "Pending" && (
            <>
              <button onClick={() => onUpdateStatus(r.id, "Accepted")}>
                Accepted
              </button>
              <button onClick={() => onUpdateStatus(r.id, "Rejected")}>
                Rejected
              </button>
            </>
          )}
          {role === "Donor" && r.status === "Accepted" && (
            <>
              <button onClick={() => onUpdateStatus(r.id, "Collected")}>
                Collected
              </button>
              <button
                className="secondary"
                onClick={() => onUpdateStatus(r.id, "Rejected")}
              >
                Cancel
              </button>
            </>
          )}
          {role === "Recipient" && r.status === "Pending" && (
            <button
              className="secondary"
              onClick={() => onUpdateStatus(r.id, "Cancelled")}
            >
              Cancel request
            </button>
          )}
        </div>
      ))}
      {!requests.length && <p>No requests yet.</p>}
    </section>
  );
}
