import React from "react";

function toLocalInputValue(isoString) {
  return new Date(
    new Date(isoString).getTime() - new Date().getTimezoneOffset() * 60000,
  )
    .toISOString()
    .slice(0, 16);
}

export default function FoodForm({ edit, onSave, onCancel, onSubmit }) {
  return (
    <section>
      <h2>{edit ? "Edit listing" : "Donate food"}</h2>
      <form
        key={edit?.id || "new"}
        onSubmit={(e) =>
          onSubmit(e, (data, form) =>
            onSave(
              {
                ...data,
                availableUntil: new Date(data.availableUntil).toISOString(),
              },
              form,
            ),
          )
        }
      >
        <input
          name="foodName"
          placeholder="Food name"
          defaultValue={edit?.foodName}
          maxLength={100}
          required
        />
        <input
          name="category"
          placeholder="Category"
          defaultValue={edit?.category}
          maxLength={100}
          required
        />
        <input
          name="quantity"
          type="number"
          min="1"
          placeholder="Quantity (servings)"
          defaultValue={edit?.quantity}
          required
        />
        <input
          name="location"
          placeholder="Pickup location"
          defaultValue={edit?.location}
          maxLength={100}
          required
        />
        <label>
          Available until
          <input
            name="availableUntil"
            type="datetime-local"
            defaultValue={edit ? toLocalInputValue(edit.availableUntil) : ""}
            required
          />
        </label>
        <button>Save listing</button>
        {edit && (
          <button type="button" onClick={onCancel}>
            Cancel
          </button>
        )}
      </form>
    </section>
  );
}
