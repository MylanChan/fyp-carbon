import * as Blockly from 'blockly';
import {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useRef,
} from 'react';
import type { ProgramAST } from '../core/vm/astTypes';
import { compileWorkspaceToAST, countWorkspaceBlocks } from './astCompiler';
import { BLOCKLAB_THEME, initBlockLabBlocks } from './blockDefinitions';
import type { SerializedWorkspace } from './starterTemplates';
import { BLOCKLAB_TOOLBOX } from './toolbox';

export interface BlocklyEditorHandle {
  compileAST: () => ProgramAST;
  loadSerialized: (state: SerializedWorkspace) => void;
  saveSerialized: () => SerializedWorkspace;
  clearToStartBlock: () => void;
  highlightBlock: (blockId: string | null) => void;
  getBlockCount: () => number;
}

interface BlocklyEditorProps {
  initialState?: SerializedWorkspace;
  highlightedBlockId: string | null;
  onWorkspaceChange?: (blockCount: number) => void;
}

export const BlocklyEditor = forwardRef<
  BlocklyEditorHandle,
  BlocklyEditorProps
>(function BlocklyEditor(
  { initialState, highlightedBlockId, onWorkspaceChange },
  ref
) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const workspaceRef = useRef<Blockly.WorkspaceSvg | null>(null);
  const onChangeRef = useRef(onWorkspaceChange);
  useEffect(() => {
    onChangeRef.current = onWorkspaceChange;
  }, [onWorkspaceChange]);

  useImperativeHandle(ref, () => ({
    compileAST: () => {
      const ws = workspaceRef.current;
      if (!ws) return { functions: {}, main: [] };
      return compileWorkspaceToAST(ws);
    },
    loadSerialized: (state: SerializedWorkspace) => {
      const ws = workspaceRef.current;
      if (!ws) return;
      Blockly.Events.disable();
      try {
        ws.clear();
        Blockly.serialization.workspaces.load(state, ws);
        ws.scrollCenter();
      } finally {
        Blockly.Events.enable();
      }
      onChangeRef.current?.(countWorkspaceBlocks(ws));
    },
    saveSerialized: () => {
      const ws = workspaceRef.current;
      if (!ws) return {};
      return Blockly.serialization.workspaces.save(ws);
    },
    clearToStartBlock: () => {
      const ws = workspaceRef.current;
      if (!ws) return;
      ws.clear();
      Blockly.serialization.workspaces.load(
        {
          blocks: {
            languageVersion: 0,
            blocks: [{ type: 'bl_start', x: 36, y: 36 }],
          },
        },
        ws
      );
      onChangeRef.current?.(countWorkspaceBlocks(ws));
    },
    highlightBlock: (blockId: string | null) => {
      const ws = workspaceRef.current;
      if (!ws) return;
      ws.highlightBlock(blockId);
    },
    getBlockCount: () => {
      const ws = workspaceRef.current;
      return ws ? countWorkspaceBlocks(ws) : 0;
    },
  }));

  useEffect(() => {
    initBlockLabBlocks();
    const el = hostRef.current;
    if (!el) return;

    const ws = Blockly.inject(el, {
      media: '/blockly-media/',
      toolbox: BLOCKLAB_TOOLBOX,
      theme: BLOCKLAB_THEME,
      renderer: 'zelos',
      trashcan: true,
      move: {
        scrollbars: true,
        drag: true,
        wheel: true,
      },
      zoom: {
        controls: true,
        wheel: true,
        startScale: 0.9,
        maxScale: 1.4,
        minScale: 0.45,
        scaleSpeed: 1.1,
      },
      grid: {
        spacing: 24,
        length: 2,
        colour: '#1E2A36',
        snap: true,
      },
    });

    workspaceRef.current = ws;

    if (initialState) {
      Blockly.serialization.workspaces.load(initialState, ws);
    } else {
      Blockly.serialization.workspaces.load(
        {
          blocks: {
            languageVersion: 0,
            blocks: [{ type: 'bl_start', x: 36, y: 36 }],
          },
        },
        ws
      );
    }
    onChangeRef.current?.(countWorkspaceBlocks(ws));

    const listener = (ev: Blockly.Events.Abstract) => {
      if (ev.isUiEvent) return;
      onChangeRef.current?.(countWorkspaceBlocks(ws));
    };
    ws.addChangeListener(listener);

    const ro = new ResizeObserver(() => {
      Blockly.svgResize(ws);
    });
    ro.observe(el);

    return () => {
      ro.disconnect();
      ws.removeChangeListener(listener);
      ws.dispose();
      workspaceRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const ws = workspaceRef.current;
    if (!ws) return;
    ws.highlightBlock(highlightedBlockId);
  }, [highlightedBlockId]);

  return (
    <div
      ref={hostRef}
      id="blockly-workspace-container"
      className="blockly-host"
    />
  );
});
