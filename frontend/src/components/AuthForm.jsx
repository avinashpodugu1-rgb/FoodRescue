import React from "react";

export default function AuthForm({
  register,
  onToggleRegister,
  onAuth,
  onSubmit,
}) {
  return (
    <section className="login">
      <h1>{register ? "Create an account" : "Welcome back"}</h1>
      <form onSubmit={(e) => onSubmit(e, onAuth)}>
        {register && (
          <>
            <input
              name="name"
              placeholder="Full name"
              maxLength={80}
              required
            />
            <select name="role">
              <option>Donor</option>
              <option>Recipient</option>
            </select>
          </>
        )}
        <input name="email" type="email" placeholder="Email" required />
        <input
          name="password"
          type="password"
          placeholder="Password"
          minLength={register ? 8 : undefined}
          maxLength={72}
          required
        />
        <button>{register ? "Register" : "Login"}</button>
      </form>
      <button className="secondary" onClick={onToggleRegister}>
        {register ? "Already registered? Login" : "Create account"}
      </button>
    </section>
  );
}
