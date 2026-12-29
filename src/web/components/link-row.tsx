import type { FormEvent } from "react";
import { useState } from "react";
import type { ListedLink, ShortLink } from "../api.ts";
import { api, messageOf } from "../api.ts";
import {
  formatClicks,
  formatDate,
  formatDateTime,
  fromLocalInput,
  isExpired,
  toLocalInput,
  withScheme,
} from "../format.ts";
import { PageLink } from "../router.tsx";
import { Dialog } from "./dialog.tsx";
import { Tape } from "./tape.tsx";

type Props = {
  link: ListedLink;
  isNew: boolean;
  onEdited: (link: ShortLink) => void;
  onDeleted: () => void;
  announce: (message: string) => void;
};

export function LinkRow({ link, isNew, onEdited, onDeleted, announce }: Props) {
  const [open, setOpen] = useState<"edit" | "delete" | null>(null);
  const [copied, setCopied] = useState(false);
  const expired = isExpired(link);

  async function copy() {
    try {
      await navigator.clipboard.writeText(link.shortUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
      announce(`Copied ${link.shortUrl}`);
    } catch {
      // Browsers allow this only on https and localhost.
      announce(`This browser blocked copying. The link is ${link.shortUrl}`);
    }
  }

  return (
    <li className="link">
      <a
        className="link-tape"
        href={link.shortUrl}
        target="_blank"
        rel="noreferrer"
        title={link.shortUrl}
      >
        <Tape code={link.code} faded={expired} feeding={isNew} />
      </a>
      <div className="link-about">
        <p className="target" title={link.targetUrl}>
          {link.targetUrl}
        </p>
        <p className="dates">
          Made {formatDate(link.createdAt)}
          {link.expiresAt &&
            `, ${expired ? "stopped" : "stops"} working ${formatDateTime(link.expiresAt)}`}
        </p>
      </div>
      <PageLink to={`/links/${link.id}`} className="clicks">
        {formatClicks(link.clicks)}
      </PageLink>
      <div className="actions">
        <button type="button" onClick={copy}>
          {copied ? "Copied" : "Copy"}
          <span className="hidden"> {link.code}</span>
        </button>
        <button type="button" onClick={() => setOpen("edit")}>
          Edit<span className="hidden"> {link.code}</span>
        </button>
        <button type="button" onClick={() => setOpen("delete")}>
          Delete<span className="hidden"> {link.code}</span>
        </button>
      </div>

      {open === "edit" && (
        <EditDialog
          link={link}
          onCancel={() => setOpen(null)}
          onEdited={(edited) => {
            setOpen(null);
            onEdited(edited);
          }}
        />
      )}
      {open === "delete" && (
        <DeleteDialog
          link={link}
          onCancel={() => setOpen(null)}
          onDeleted={onDeleted}
        />
      )}
    </li>
  );
}

function EditDialog({
  link,
  onCancel,
  onEdited,
}: {
  link: ShortLink;
  onCancel: () => void;
  onEdited: (link: ShortLink) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const oldExpiry = toLocalInput(link.expiresAt);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const targetUrl = withScheme(String(fields.get("targetUrl")).trim());
    const expiry = String(fields.get("expiresAt"));
    // Sending an expiry that has already passed would be refused.
    const changes = {
      ...(targetUrl !== link.targetUrl && { targetUrl }),
      ...(expiry !== oldExpiry && { expiresAt: fromLocalInput(expiry) }),
    };
    if (Object.keys(changes).length === 0) return onCancel();

    setBusy(true);
    setError(null);
    try {
      onEdited(await api.editLink(link.id, changes));
    } catch (err) {
      setError(messageOf(err));
      setBusy(false);
    }
  }

  return (
    <Dialog title={`Edit ${link.code}`} onCancel={onCancel}>
      <form onSubmit={save}>
        <label>
          Goes to
          <input
            name="targetUrl"
            type="text"
            inputMode="url"
            defaultValue={link.targetUrl}
            maxLength={2048}
            required
          />
        </label>
        <label>
          Stops working on
          <input
            name="expiresAt"
            type="datetime-local"
            defaultValue={oldExpiry}
          />
          <small>Leave empty to keep it for good</small>
        </label>
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <div className="dialog-buttons">
          <button type="submit" className="key" disabled={busy}>
            Save changes
          </button>
          <button type="button" onClick={onCancel}>
            Cancel
          </button>
        </div>
      </form>
    </Dialog>
  );
}

function DeleteDialog({
  link,
  onCancel,
  onDeleted,
}: {
  link: ShortLink;
  onCancel: () => void;
  onDeleted: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function remove() {
    setBusy(true);
    setError(null);
    try {
      await api.deleteLink(link.id);
      onDeleted();
    } catch (err) {
      setError(messageOf(err));
      setBusy(false);
    }
  }

  return (
    <Dialog title={`Delete ${link.code}?`} onCancel={onCancel}>
      <p>
        The link stops working for everyone who has it. You can’t undo this or
        use the name again.
      </p>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <div className="dialog-buttons">
        <button
          type="button"
          className="danger"
          disabled={busy}
          onClick={remove}
        >
          Delete link
        </button>
        <button type="button" onClick={onCancel}>
          Keep link
        </button>
      </div>
    </Dialog>
  );
}
