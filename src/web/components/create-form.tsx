import type { FormEvent } from "react";
import { useState } from "react";
import type { ShortLink } from "../api.ts";
import { api, messageOf } from "../api.ts";
import { fromLocalInput, toLocalInput, withScheme } from "../format.ts";

type Props = { onCreated: (link: ShortLink) => void };

export function CreateForm({ onCreated }: Props) {
  const [showOptions, setShowOptions] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const fields = new FormData(form);
    const alias = String(fields.get("alias") ?? "").trim();
    setBusy(true);
    setError(null);
    try {
      const link = await api.createLink({
        targetUrl: withScheme(String(fields.get("targetUrl")).trim()),
        ...(alias && { alias }),
        expiresAt: fromLocalInput(String(fields.get("expiresAt") ?? "")),
      });
      form.reset();
      setShowOptions(false);
      onCreated(link);
    } catch (err) {
      setError(messageOf(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="machine" onSubmit={create}>
      <label htmlFor="target">Paste a long address</label>
      <div className="machine-row">
        <input
          id="target"
          name="targetUrl"
          type="text"
          inputMode="url"
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          maxLength={2048}
          placeholder="example.com/a/very/long/page"
          required
        />
        <button type="submit" className="key" disabled={busy}>
          {busy ? "Shortening" : "Shorten"}
        </button>
      </div>

      <button
        type="button"
        className="quiet"
        aria-expanded={showOptions}
        onClick={() => setShowOptions(!showOptions)}
      >
        {showOptions
          ? "Use a random name and no expiry"
          : "Choose the name or an expiry date"}
      </button>
      {showOptions && (
        <div className="machine-options">
          <label>
            Name
            <span className="prefixed">
              <span aria-hidden="true">{window.location.host}/</span>
              <input
                name="alias"
                type="text"
                autoComplete="off"
                autoCapitalize="none"
                spellCheck={false}
                pattern="[A-Za-z0-9_\-]{3,32}"
                title="3 to 32 letters, digits, hyphens or underscores"
              />
            </span>
            <small>3 to 32 letters, digits, - or _</small>
          </label>
          <label>
            Stops working on
            <input
              name="expiresAt"
              type="datetime-local"
              min={toLocalInput(new Date().toISOString())}
            />
            <small>Leave empty to keep it for good</small>
          </label>
        </div>
      )}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
    </form>
  );
}
