import React from "react";

const MAX_IMAGE_BYTES = 2 * 1024 * 1024;

export default function FoodCard({
  item,
  role,
  onEdit,
  onRequest,
  onUploadImage,
  onClose,
  onSubmit,
}) {
  const isExpired =
    item.status === "Available" && new Date(item.availableUntil) <= new Date();
  const displayStatus = isExpired ? "Expired" : item.status;

  return (
    <article>
      {item.image && (
        <img src={"/api/images/" + item.image} alt={item.foodName} />
      )}
      <h3>{item.foodName}</h3>
      <p>
        {item.category} · {item.quantity} servings
      </p>
      <p>{item.location}</p>
      <p>Until {new Date(item.availableUntil).toLocaleString()}</p>
      <b>{displayStatus}</b>
      {role === "Recipient" && (
        <form onSubmit={(e) => onSubmit(e, (d) => onRequest(item.id, d))}>
          <input
            name="requestedQuantity"
            type="number"
            min="1"
            max={item.quantity}
            required
            placeholder="Servings"
          />
          <button>Request food</button>
        </form>
      )}
      {role === "Donor" && (
        <>
          <button
            onClick={() => onEdit(item)}
            disabled={item.status !== "Available"}
          >
            Edit
          </button>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const form = e.currentTarget;
              const file = form.elements.image?.files?.[0];
              const data = new FormData(form);
              onUploadImage(item.id, file, data, MAX_IMAGE_BYTES);
            }}
          >
            <input
              type="file"
              name="image"
              accept="image/png,image/jpeg"
              required
            />
            <button>Upload image</button>
          </form>
        </>
      )}
      {role !== "Recipient" && item.status === "Available" && (
        <button className="secondary" onClick={() => onClose(item.id)}>
          Close listing
        </button>
      )}
    </article>
  );
}
