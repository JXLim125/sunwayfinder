"use client";

import { useActionState } from "react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { login, type LoginState } from "./actions";

const start: LoginState = { error: null, loginId: "" };

export function LoginForm({ label, next }: { label: string; next: string | null }) {
  const [state, action, pending] = useActionState(login, start);
  return (
    <form
      action={action}
      noValidate
      onSubmit={(event) => {
        if (!event.currentTarget.checkValidity()) event.preventDefault();
      }}
    >
      {state.error && <Alert variant="error">{state.error}</Alert>}
      {next && <input type="hidden" name="next" value={next} />}
      <Field
        label={label}
        name="loginId"
        missing="Enter your ID."
        defaultValue={state.loginId}
        autoComplete="username"
        autoCapitalize="characters"
        spellCheck={false}
        maxLength={20}
        required
      />
      <Field
        label="Password"
        name="password"
        type="password"
        missing="Enter your password."
        autoComplete="current-password"
        required
      />
      <Button type="submit" pending={pending} pendingLabel="Logging in…" className="wide">
        Log in
      </Button>
    </form>
  );
}
