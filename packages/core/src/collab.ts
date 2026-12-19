import type { Extensions } from "@tiptap/core";
import { Collaboration } from "@tiptap/extension-collaboration";
import { CollaborationCaret } from "@tiptap/extension-collaboration-caret";
import * as Y from "yjs";
import { Awareness, applyAwarenessUpdate, encodeAwarenessUpdate } from "y-protocols/awareness";

export interface EditorCollabUser {
  name: string;
  color: string;
}

/**
 * Collaboration options forwarded to both shells.
 * Runtime dependencies: `yjs`, `y-protocols` and the two TipTap collaboration packages.
 */
export interface EditorCollabOptions {
  /** Shared Yjs document backing the editor content. */
  document: Y.Doc;
  /** Yjs XmlFragment name inside the document. Defaults to `"default"`. */
  field?: string;
  /** Awareness instance (usually `provider.awareness`) used to show remote cursors. */
  awareness?: Awareness;
  /** Local user shown on the remote cursor label. */
  user?: EditorCollabUser;
}

const DEFAULT_COLLAB_USER: EditorCollabUser = { name: "Guest", color: "#54a9ff" };

/** Build the Collaboration / CollaborationCaret extensions for a KEditor session. */
export function createCollabExtensions(options: EditorCollabOptions): Extensions {
  const extensions: Extensions = [
    Collaboration.configure({
      document: options.document,
      field: options.field ?? "default",
    }),
  ];
  if (options.awareness) {
    const user = options.user ?? DEFAULT_COLLAB_USER;
    extensions.push(
      CollaborationCaret.configure({
        // CollaborationCaret only reads `provider.awareness`; any provider object works.
        provider: { awareness: options.awareness },
        user: { name: user.name, color: user.color },
      }),
    );
  }
  return extensions;
}

export interface LocalCollabPeer {
  id: string;
  user: EditorCollabUser;
  document: Y.Doc;
  awareness: Awareness;
}

export interface LocalCollabNetwork {
  peers: LocalCollabPeer[];
  /** Stop relaying updates and destroy the docs/awareness instances. */
  destroy: () => void;
}

const LOCAL_RELAY_ORIGIN = Symbol("kui-local-collab-relay");

/**
 * In-memory relay that connects several Yjs docs + awareness instances.
 * Useful for demos, tests and same-page previews; production apps normally pass the
 * document/awareness from a websocket provider (Hocuspocus, y-websocket, ...).
 */
export function createLocalCollabNetwork(users: EditorCollabUser[]): LocalCollabNetwork {
  const peers: LocalCollabPeer[] = users.map((user, index) => {
    const document = new Y.Doc();
    return {
      id: `peer-${index + 1}`,
      user,
      document,
      awareness: new Awareness(document),
    };
  });

  const cleanups: Array<() => void> = [];

  peers.forEach((source) => {
    const handleDocUpdate = (update: Uint8Array, origin: unknown) => {
      if (origin === LOCAL_RELAY_ORIGIN) return;
      peers.forEach((target) => {
        if (target === source) return;
        Y.applyUpdate(target.document, update, LOCAL_RELAY_ORIGIN);
      });
    };
    source.document.on("update", handleDocUpdate);
    cleanups.push(() => source.document.off("update", handleDocUpdate));

    const handleAwarenessUpdate = (
      changes: { added: number[]; updated: number[]; removed: number[] },
      origin: unknown,
    ) => {
      if (origin === LOCAL_RELAY_ORIGIN) return;
      const changed = [...changes.added, ...changes.updated, ...changes.removed];
      if (changed.length === 0) return;
      const update = encodeAwarenessUpdate(source.awareness, changed);
      peers.forEach((target) => {
        if (target === source) return;
        applyAwarenessUpdate(target.awareness, update, LOCAL_RELAY_ORIGIN);
      });
    };
    source.awareness.on("update", handleAwarenessUpdate);
    cleanups.push(() => source.awareness.off("update", handleAwarenessUpdate));
  });

  // Seed every peer with the initial state of all the others.
  peers.forEach((source) => {
    peers.forEach((target) => {
      if (target === source) return;
      Y.applyUpdate(target.document, Y.encodeStateAsUpdate(source.document), LOCAL_RELAY_ORIGIN);
    });
  });

  let destroyed = false;
  return {
    peers,
    destroy: () => {
      if (destroyed) return;
      destroyed = true;
      cleanups.splice(0).forEach((cleanup) => cleanup());
      peers.forEach((peer) => {
        peer.awareness.destroy();
        peer.document.destroy();
      });
    },
  };
}
