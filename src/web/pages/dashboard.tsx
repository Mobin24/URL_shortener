import { useCallback, useEffect, useState } from "react";
import type { ListedLink, ShortLink } from "../api.ts";
import { api, messageOf } from "../api.ts";
import { CreateForm } from "../components/create-form.tsx";
import { LinkRow } from "../components/link-row.tsx";
import { PageTitle } from "../components/page-title.tsx";

export function DashboardPage() {
  const [links, setLinks] = useState<ListedLink[] | null>(null);
  const [next, setNext] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [newId, setNewId] = useState<number | null>(null);
  const [deletedId, setDeletedId] = useState<number | null>(null);
  const [announcement, setAnnouncement] = useState("");

  const load = useCallback(async (before?: number) => {
    setError(null);
    try {
      const page = await api.links(before);
      setLinks((shown) =>
        before && shown ? [...shown, ...page.links] : page.links,
      );
      setNext(page.next);
    } catch (err) {
      setError(messageOf(err));
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  function addLink(link: ShortLink) {
    setLinks((shown) => [{ ...link, clicks: 0 }, ...(shown ?? [])]);
    setNewId(link.id);
    setAnnouncement(`${link.shortUrl} is ready`);
  }

  const replaceLink = (edited: ShortLink) => {
    setLinks(
      (shown) =>
        shown?.map((link) =>
          link.id === edited.id ? { ...link, ...edited } : link,
        ) ?? null,
    );
    setAnnouncement(`Saved ${edited.code}`);
  };

  const removeLink = ({ id, code }: ShortLink) => {
    setLinks((shown) => shown?.filter((link) => link.id !== id) ?? null);
    setDeletedId(id);
    setAnnouncement(`Deleted ${code}`);
  };

  return (
    <main>
      <CreateForm onCreated={addLink} />

      <section className="sheet links">
        <PageTitle title="Your links" focusKey={deletedId} />
        <p className="announcement" role="status">
          {announcement}
        </p>
        {links === null && !error && <p>Loading your links…</p>}
        {links?.length === 0 && (
          <p>No links yet. Paste an address above to make your first one.</p>
        )}
        {links && links.length > 0 && (
          <ul>
            {links.map((link) => (
              <LinkRow
                key={link.id}
                link={link}
                isNew={link.id === newId}
                onEdited={replaceLink}
                onDeleted={() => removeLink(link)}
                announce={setAnnouncement}
              />
            ))}
          </ul>
        )}
        {error && (
          <div className="error" role="alert">
            <p>{error}</p>
            <button
              type="button"
              onClick={() => load(links && next ? next : undefined)}
            >
              Try again
            </button>
          </div>
        )}
        {next !== null && !error && (
          <button type="button" onClick={() => load(next)}>
            Show older links
          </button>
        )}
      </section>
    </main>
  );
}
