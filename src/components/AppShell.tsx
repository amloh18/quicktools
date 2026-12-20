import React from 'react';
import useWritingEngine from '../hooks/useWritingEngine';
import IdleLauncher from './IdleLauncher';
import LeftToolRail from './LeftToolRail';
import LegendPopover from './LegendPopover';
import RightDrawer from './RightDrawer';
import SplitEditor from './SplitEditor';
import TopModeBar from './TopModeBar';

export function AppShell() {
  const {
    state,
    dispatch,
    sourceStats,
    outputStats,
    runPrimary,
    runCompare,
    preloadModel,
    cancelDownload,
    stop,
    unloadModel,
    importFile,
  } = useWritingEngine();

  return (
    <div className="h-[calc(100vh-79px)] m-3 mt-0 rounded-[22px] border border-[var(--ax-line)] shadow-sm overflow-hidden flex flex-col bg-[var(--ax-surface)] text-[var(--ax-ink)]">
      <TopModeBar
        machine={state.machine}
        mode={state.mode}
        synonyms={state.synonyms}
        language={state.language}
        customInstruction={state.customInstruction}
        legendOpen={state.legendOpen}
        modelReady={state.modelReady}
        offlineCached={state.offlineCached}
        deviceLabel={state.deviceLabel}
        onSelectMode={(mode) => dispatch({ type: 'SET_MODE', mode })}
        onSynonymsChange={(synonyms) => dispatch({ type: 'SET_SYNONYMS', synonyms })}
        onLanguageChange={(language) => dispatch({ type: 'SET_LANGUAGE', language })}
        onCustomInstructionChange={(instruction) => dispatch({ type: 'SET_CUSTOM_INSTRUCTION', instruction })}
        onToggleLegend={() => dispatch({ type: 'TOGGLE_LEGEND' })}
      />

      <div className="flex-1 min-h-0 flex overflow-hidden">
        <LeftToolRail
          activeTool={state.tool}
          modelReady={state.modelReady}
          offlineCached={state.offlineCached}
          deviceLabel={state.deviceLabel}
          onSelectTool={(tool) => dispatch({ type: 'SELECT_TOOL', tool })}
          onOpenOfflineSettings={() => dispatch({ type: 'SET_DRAWER', drawer: 'settings' })}
        />

        <div className="flex-1 min-w-0 min-h-0 flex flex-col overflow-hidden bg-[var(--ax-bg)]">
          {state.machine === 'idle' ? (
            <IdleLauncher
              activeTool={state.tool}
              sourceText={state.sourceText}
              importedFileName={state.importedFileName}
              modelReady={state.modelReady}
              offlineCached={state.offlineCached}
              deviceLabel={state.deviceLabel}
              onSourceChange={(text) => dispatch({ type: 'SET_SOURCE', text })}
              onImportFile={(file) => void importFile(file)}
              onSelectQuickTool={(tool) => {
                dispatch({ type: 'SELECT_TOOL', tool });
                if (state.sourceText.trim()) runPrimary(tool);
              }}
              onLaunch={() => {
                dispatch({ type: 'ENTER_WORKSPACE' });
                if (state.sourceText.trim()) runPrimary();
              }}
              onStarterClick={(tool, prompt) => {
                dispatch({ type: 'SELECT_TOOL', tool });
                dispatch({ type: 'SET_SOURCE', text: prompt });
                dispatch({ type: 'ENTER_WORKSPACE' });
                setTimeout(() => runPrimary(tool), 0);
              }}
            />
          ) : (
            <SplitEditor
              state={state}
              sourceStats={sourceStats}
              outputStats={outputStats}
              onSourceChange={(text) => dispatch({ type: 'SET_SOURCE', text })}
              onImportFile={(file) => void importFile(file)}
              onRunPrimary={() => runPrimary()}
              onPause={() => dispatch({ type: 'PAUSE_STREAM' })}
              onResume={() => dispatch({ type: 'RESUME_STREAM' })}
              onStop={stop}
              onCancelDownload={cancelDownload}
              onUnloadModel={unloadModel}
              onRetryWasm={() => {
                dispatch({ type: 'SET_PREFER_DEVICE', device: 'wasm' });
                unloadModel();
                runPrimary();
              }}
              onSentenceChange={(index) => dispatch({ type: 'SET_SENTENCE', index })}
              onGoIdle={() => dispatch({ type: 'GO_IDLE' })}
              onCompareModesChange={(left, right) => dispatch({ type: 'SET_COMPARE_MODES', left, right })}
              onRunCompare={() => runCompare()}
              onExitCompare={(adoptText, adoptMode) => {
                if (adoptMode) dispatch({ type: 'SET_MODE', mode: adoptMode });
                if (adoptText) dispatch({ type: 'FINISH_STREAM', finalText: adoptText });
                else dispatch({ type: 'ENTER_WORKSPACE' });
              }}
            />
          )}
        </div>

        <RightDrawer
          activeTab={state.drawer}
          tone={state.tone}
          preferDevice={state.preferDevice}
          modelReady={state.modelReady}
          offlineCached={state.offlineCached}
          deviceLabel={state.deviceLabel}
          stats={state.outputText ? outputStats : sourceStats}
          sourceText={state.sourceText}
          analysis={state.analysis}
          history={state.history}
          onToggleTab={(drawer) => {
            dispatch({ type: 'SET_DRAWER', drawer });
            if (drawer === 'compare' && state.drawer !== 'compare' && state.sourceText.trim()) {
              runCompare();
            }
          }}
          onToneChange={(tone) => dispatch({ type: 'SET_TONE', tone })}
          onPreferDeviceChange={(device) => dispatch({ type: 'SET_PREFER_DEVICE', device })}
          onPreloadModel={preloadModel}
          onUnloadModel={unloadModel}
          onClearHistory={() => dispatch({ type: 'CLEAR_HISTORY' })}
          onRestoreHistory={(entry) => dispatch({ type: 'RESTORE_HISTORY', entry })}
          onDeleteHistory={(id) => dispatch({ type: 'DELETE_HISTORY', id })}
          onJumpToSentence={(index) => dispatch({ type: 'SET_SENTENCE', index })}
        />
      </div>

      <LegendPopover
        open={state.legendOpen}
        onClose={() => dispatch({ type: 'TOGGLE_LEGEND', open: false })}
      />
    </div>
  );
}

export default AppShell;
