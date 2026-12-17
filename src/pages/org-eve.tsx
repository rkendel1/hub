/**
 * Settings → Organization EVE (administrators). Connect Hub to the organization's EVE with the grant her application
 * issued to Hub's connection, and choose where in Hub she may be used: Ask, Meetings, and every workspace, none, or
 * selected ones. The server decides who may change this (feltkit/orgeve.ts); this screen only arranges it.
 */
import { useEffect, useState, type FormEvent } from "react";
import { useMutation, useQueryState, useTenant } from "@feltdb/feltkit/react";
import { Alert, Button, Checkbox, FieldGroup, Loading, Select, TextField } from "@stack-ui/react";
import { api } from "../../feltkit/_generated/api.js";

type Scope = "all" | "none" | "selected";

export function OrgEveSettings({ onError }: { onError: (e: unknown) => void }) {
  const current = useQueryState(api.orgeve.get, {});
  const history = useQueryState(api.orgeve.history, {});
  const save = useMutation(api.orgeve.save);
  const tenant = useTenant();
  const [grantRef, setGrantRef] = useState("");
  const [ask, setAsk] = useState(true);
  const [meetings, setMeetings] = useState(true);
  const [scope, setScope] = useState<Scope>("all");
  const [selected, setSelected] = useState<string[]>([]);
  const [note, setNote] = useState("");
  const loaded = current.data;
  useEffect(() => {
    if (!loaded) return;
    setGrantRef(loaded.grantRef ?? "");
    setAsk(loaded.ask);
    setMeetings(loaded.meetings);
    setScope(loaded.workspaces);
    setSelected(loaded.workspaceIds);
  }, [loaded?.updatedAt, loaded?.saved]);

  if (current.error && !current.data) return null; // not an administrator: nothing to show
  if (!loaded) return <Loading what="Loading Organization EVE" />;

  const known = tenant.tenants.map((w) => ({ id: w.id, name: w.name }));
  const others = selected.filter((id) => !known.some((w) => w.id === id));
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setNote("");
    try {
      await save({ ...(grantRef.trim() ? { grantRef: grantRef.trim() } : {}), ask, meetings, workspaces: scope, workspaceIds: scope === "selected" ? selected : [] });
      setNote("Saved. It applies at once, everywhere in Hub.");
    } catch (error) {
      onError(error);
    }
  };
  const toggle = (id: string, on: boolean) => setSelected((x) => (on ? [...new Set([...x, id])] : x.filter((y) => y !== id)));

  return (
    <section className="card stack" data-testid="org-eve-settings" aria-labelledby="org-eve-title">
      <h2 id="org-eve-title">Organization EVE</h2>
      <p className="muted">
        Connect Hub to your organization's EVE once, then choose where people can use her. In Org EVE, connect Hub as one
        application of kind <strong>Hub</strong> (it covers Meetings, workspaces and work requests) and enable it to ask EVE for work;
        paste the grant it shows here. Hub's connection token is set by the operator, never here.
      </p>
      {!loaded.grantRef && loaded.saved ? <Alert tone="attention">Not connected: no workspace has her until a grant is saved.</Alert> : null}
      <form className="stack" onSubmit={(e) => void submit(e)}>
        <TextField id="org-eve-grant" label="Grant for Hub's connection" hint="The grant reference Org EVE shows for Hub's connection. Leave empty to disconnect." value={grantRef} onChange={setGrantRef} maxlength={200} autocomplete="off" spellcheck="false" />
        <FieldGroup id="org-eve-places" legend="Where people can use her">
          <Checkbox id="org-eve-ask" label="Ask (a message addressed to Eve in My Work)" checked={ask} onChange={setAsk} />
          <Checkbox id="org-eve-meetings" label="Meetings (hosts can add her to a meeting)" checked={meetings} onChange={setMeetings} />
        </FieldGroup>
        <Select
          id="org-eve-workspaces"
          label="Workspaces (@eve in conversations)"
          value={scope}
          options={[{ value: "all", label: "Every workspace" }, { value: "selected", label: "Selected workspaces" }, { value: "none", label: "No workspace" }]}
          onChange={(v) => setScope(v as Scope)}
        />
        {scope === "selected" ? (
          <FieldGroup id="org-eve-selected" legend="Selected workspaces" hint="The workspaces you belong to. Workspaces selected by someone else stay selected unless you clear them.">
            {known.map((w) => <Checkbox key={w.id} id={`org-eve-ws-${w.id}`} label={w.name} checked={selected.includes(w.id)} onChange={(on) => toggle(w.id, on)} />)}
            {others.map((id) => <Checkbox key={id} id={`org-eve-ws-${id}`} label={`A workspace you are not in (${id})`} checked onChange={(on) => toggle(id, on)} />)}
            {!known.length && !others.length ? <p className="muted">You are not in any workspace yet.</p> : null}
          </FieldGroup>
        ) : null}
        <div className="row">
          <Button type="submit" variant="primary" label="Save" />
          {note ? <span role="status" className="muted">{note}</span> : null}
        </div>
      </form>
      {history.data?.length ? (
        <details>
          <summary>Changes</summary>
          <ul className="stack">
            {history.data.map((h, i) => <li key={i}><span className="muted">{new Date(h.at).toLocaleString()} · {h.by}:</span> {h.summary}</li>)}
          </ul>
        </details>
      ) : null}
    </section>
  );
}
