/**
 * Workspaces: Multiplayer's conversations (channels, direct messages, threads, files, the room agent) inside Hub.
 *
 * A workspace is a FeltKit tenant: creating one, switching, members and invitations are FeltKit's own screens, and the
 * session's workspace is FeltKit's. This page chooses what shows: no workspace yet, a new one or the sample one;
 * otherwise it enters the workspace (multiplayer_me:ensure) and shows it. What Hub adds is done by its workflows
 * (feltkit/workflows.ts), each authorized by the modules it touches: the workspace's shared canvas, and a meeting
 * started from a conversation.
 */
import { useEffect, useState } from "react";
import { CreateTenant, useConnectionState, useFeltKit, useMutation, useQueryState, useTenant } from "@feltdb/feltkit/react";
import { Button, Loading } from "@stack-ui/react";
import { api } from "../../feltkit/_generated/api.js";
import { WorkspaceView } from "../../modules/multiplayer/src/Workspace";
import { Toasts, useToasts } from "../../modules/multiplayer/src/ui";
import { go } from "../routes";
import { enterWorkspace } from "../enter-workspace";

export function Workspaces({ onError, openNavigation }: { onError: (e: unknown) => void; openNavigation?: () => void }) {
  const tenant = useTenant();
  const live = useConnectionState();
  const toasts = useToasts();
  const [seeding, setSeeding] = useState(false);
  let body;
  if (seeding || tenant.loading) body = <Loading what={seeding ? "Setting up the sample workspace" : "Loading your workspaces"} />;
  else if (!tenant.current) body = <Onboarding onSeeding={setSeeding} onError={onError} />;
  else body = <Enter key={tenant.current.id} workspaceId={tenant.current.id} live={live} toasts={toasts} onError={onError} {...(openNavigation ? { openNavigation } : {})} />;
  return (
    <div className="hub-mod-multiplayer" data-testid="workspaces">
      {body}
      <Toasts {...toasts} />
    </div>
  );
}

/** Enter the session's workspace (profile, default channels), then show it. */
function Enter(props: { workspaceId: string; live: boolean; toasts: ReturnType<typeof useToasts>; onError: (e: unknown) => void; openNavigation?: () => void }) {
  const ensure = useMutation(api.multiplayer_me.ensure);
  const me = useQueryState(api.multiplayer_me.get, {});
  const board = useMutation(api.workflows.workspaceBoard);
  const meeting = useMutation(api.workflows.meetingFromConversation);
  const [entered, setEntered] = useState(false);
  useEffect(() => {
    void enterWorkspace(ensure).then(() => setEntered(true), props.onError);
  }, []);
  if (me.error) return <div className="center"><div className="card narrow error-text" role="alert">{me.error.message}</div></div>;
  if (!entered || !me.data) return <Loading what="Opening the workspace" />;
  return (
    <WorkspaceView
      workspaceId={props.workspaceId}
      me={me.data.participant}
      live={props.live}
      toasts={props.toasts}
      hub={{
        openBoard: () => void board({}).then((r) => go(`/w/${encodeURIComponent(r.ref)}`), props.onError),
        startMeeting: (channelId) => void meeting({ channelId }).then((r) => go(`/m/${r.code}`), props.onError),
        navigate: (path) => go(path),
        ...(props.openNavigation ? { openNavigation: props.openNavigation } : {}),
      }}
    />
  );
}

/** No workspace yet (or none chosen): FeltKit's CreateTenant, and the sample workspace. */
function Onboarding({ onSeeding, onError }: { onSeeding: (on: boolean) => void; onError: (e: unknown) => void }) {
  const client = useFeltKit();
  const sample = async () => {
    onSeeding(true);
    try {
      await client.createTenant("Northwind Labs");
      await enterWorkspace(() => client.mutation(api.multiplayer_me.ensure, {}));
      await client.mutation(api.multiplayer_demo.seed, {});
    } catch (e) {
      onError(e);
    } finally {
      onSeeding(false);
    }
  };
  return (
    <main className="onboarding">
      <div className="onboarding-card">
        <h1>Workspaces</h1>
        <p className="lead">Workspaces are where your team and your agents talk: channels, direct messages and threads, each with a shared canvas and meetings one click away.</p>
        <CreateTenant title="Your workspaces" className="embedded" />
        <section className="demo-box">
          <div>
            <h2>Explore a sample workspace</h2>
            <p className="muted">Northwind Labs: four colleagues midway through planning a launch, a private channel and a direct message waiting for you.</p>
          </div>
          <Button variant="secondary" label="Open sample workspace" onClick={() => void sample()} attrs={{ "data-testid": "sample-workspace" }} />
        </section>
      </div>
    </main>
  );
}
