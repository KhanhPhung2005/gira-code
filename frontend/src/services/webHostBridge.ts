type Host = { postMessage(message: unknown): void };

const TOKEN_STORAGE_KEY = 'gira_session_token';

function getInitialToken(): string {
  const envToken = ((import.meta as any).env?.VITE_GIRA_TOKEN as string) || '';
  try {
    const params = new URLSearchParams(window.location.search);
    const urlToken = params.get('token');
    if (urlToken) {
      localStorage.setItem(TOKEN_STORAGE_KEY, urlToken);
      return urlToken;
    }
    return localStorage.getItem(TOKEN_STORAGE_KEY) || envToken;
  } catch {
    return envToken;
  }
}

function emit(payload: unknown): void {
  window.postMessage(payload, '*');
}

function csvCell(value: unknown): string {
  const str = value == null ? '' : String(value);
  return /[",\r\n]/.test(str) ? `"${str.replace(/"/g, '""')}"` : str;
}

function mapReviewPriority(raw: any): Record<string, any> | undefined {
  if (!raw || !Array.isArray(raw.files)) return undefined;
  const out: Record<string, any> = {};
  for (const item of raw.files) {
    if (!item?.path) continue;
    out[item.path] = {
      rank: item.rank,
      top: item.priority === 'top',
      evidence: Array.isArray(item.evidence) ? item.evidence : [],
      warnings: Array.isArray(item.warnings) ? item.warnings : [],
    };
  }
  return out;
}

function mapMlRanking(raw: any): any | undefined {
  if (!raw || !Array.isArray(raw.files)) return undefined;
  const files: Record<string, any> = {};
  for (const item of raw.files) {
    if (!item?.path) continue;
    files[item.path] = {
      rank: item.rank,
      top: item.priority === 'top',
      score: item.score,
      top_factor: item.top_factor,
      features: item.features ?? {},
      contributions: item.contributions ?? {},
    };
  }
  return {
    model: raw.model ?? 'gira-rank-v6',
    flagged: raw.flagged ?? 0,
    total: raw.total ?? raw.files.length,
    unscored: Array.isArray(raw.unscored_files) ? raw.unscored_files : [],
    evidence: raw.evidence,
    files,
  };
}

function mapCodeHealth(raw: any): any | undefined {
  if (!raw || !Array.isArray(raw.files)) return undefined;
  const files: Record<string, any> = {};
  for (const item of raw.files) {
    if (!item?.path) continue;
    files[item.path] = {
      score: item.score,
      level: item.level,
      hotspot: item.hotspot ?? null,
      findings: Array.isArray(item.findings) ? item.findings : [],
    };
  }
  const unavailable: Record<string, string> = {};
  if (Array.isArray(raw.unavailable_files)) {
    for (const item of raw.unavailable_files) {
      if (item?.path) unavailable[item.path] = item.reason ?? 'unavailable';
    }
  }
  return {
    policy: raw.policy,
    hotspot_policy: raw.hotspot_policy ?? null,
    hotspots: raw.hotspots ?? 0,
    files,
    unavailable,
  };
}

export function createWebHostBridge(): Host {
  let token = getInitialToken();
  let apiPrefix = '';
  let repositoryId = 'default';
  let lastScanId = '';
  let lastResult: any = null;
  let activeAbort: AbortController | null = null;

  async function apiFetch(path: string, init: RequestInit = {}): Promise<Response> {
    const headers = new Headers(init.headers);
    if (token) {
      headers.set('Authorization', `Bearer ${token}`);
    }
    if (init.body && !headers.has('Content-Type')) {
      headers.set('Content-Type', 'application/json');
    }
    return fetch(path, { ...init, headers });
  }

  async function handleReady(): Promise<void> {
    try {
      const healthRes = await apiFetch('/api/v1/health');
      if (healthRes.status === 401 || healthRes.status === 403) {
        emit({ command: 'repository', status: token ? 'token_invalid' : 'missing_token', endpoint: window.location.origin });
        return;
      }
      if (!healthRes.ok) {
        emit({ command: 'repository', status: 'offline', endpoint: window.location.origin });
        return;
      }
      const health = await healthRes.json();
      const repoRes = await apiFetch(`${apiPrefix}/api/v1/repository`);
      if (repoRes.status === 401 || repoRes.status === 403) {
        emit({ command: 'repository', status: token ? 'token_invalid' : 'missing_token', endpoint: window.location.origin });
        return;
      }
      if (!repoRes.ok) {
        emit({ command: 'repository', status: 'offline', endpoint: window.location.origin });
        return;
      }
      const repo = await repoRes.json();
      if (repo.repository_id) {
        repositoryId = repo.repository_id;
      }
      emit({
        command: 'repository',
        status: 'ready',
        workspacePath: repo.root_path,
        endpoint: window.location.origin,
        rootPath: repo.root_path,
        branch: repo.branch ?? null,
        fullCommitHash: repo.full_commit_hash,
        shallow: Boolean(repo.shallow),
        configuration: repo.configuration,
        warnings: repo.warnings ?? [],
        pilotModelEnabled: Boolean(health.pilot_model_enabled),
        probabilityEnabled: health.defect_probability === 'on' || health.defect_probability === true,
        mlRankingAvailable: Boolean(health.ml_ranking),
      });
    } catch {
      emit({ command: 'repository', status: 'offline', endpoint: window.location.origin });
    }
  }

  async function handleSelectLocalFolder(folderPath: string): Promise<void> {
    const trimmed = folderPath.trim();
    if (!trimmed) {
      apiPrefix = '';
      await handleReady();
      return;
    }
    try {
      const res = await apiFetch('/api/v1/local/repositories', {
        method: 'POST',
        body: JSON.stringify({ path: trimmed }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        emit({ command: 'error', message: data?.error?.message || data?.detail || `Failed to open folder (${res.status})` });
        return;
      }
      if (data.session_id) {
        apiPrefix = `/local/${data.session_id}`;
      }
      await handleReady();
    } catch (err: any) {
      emit({ command: 'error', message: err?.message || 'Failed to switch local folder.' });
    }
  }

  async function handleBrowseFolder(): Promise<void> {
    try {
      const res = await apiFetch('/api/v1/local/browse-folder', { method: 'POST' });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        emit({ command: 'error', message: data?.error?.message || `Folder dialog failed (${res.status})` });
        return;
      }
      if (data.cancelled || !data.path) return;
      await handleSelectLocalFolder(String(data.path));
    } catch (err: any) {
      emit({ command: 'error', message: err?.message || 'Unable to open folder browser.' });
    }
  }

  async function handleUploadZip(file: File): Promise<void> {
    try {
      const res = await apiFetch('/api/v1/local/upload-zip', {
        method: 'POST',
        headers: { 'Content-Type': 'application/octet-stream' },
        body: file,
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        emit({ command: 'error', message: data?.error?.message || data?.detail || `Zip upload failed (${res.status})` });
        return;
      }
      if (data.session_id) {
        apiPrefix = `/local/${data.session_id}`;
      }
      await handleReady();
    } catch (err: any) {
      emit({ command: 'error', message: err?.message || 'Failed to upload .zip repository.' });
    }
  }

  async function handleImportGithub(url: string): Promise<void> {
    const trimmed = url.trim();
    if (!trimmed) {
      apiPrefix = '';
      await handleReady();
      return;
    }
    try {
      const res = await apiFetch('/api/v1/github/repositories', {
        method: 'POST',
        body: JSON.stringify({ url: trimmed }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        emit({ command: 'error', message: data?.error?.message || data?.detail || `GitHub import failed (${res.status})` });
        return;
      }
      if (data.session_id) {
        apiPrefix = `/github/${data.session_id}`;
      }
      if (data.repository_id) {
        repositoryId = data.repository_id;
      }
      await handleReady();
    } catch (err: any) {
      emit({ command: 'error', message: err?.message || 'Failed to import GitHub repository.' });
    }
  }

  async function handleScan(revision: string): Promise<void> {
    activeAbort?.abort();
    const controller = new AbortController();
    activeAbort = controller;
    const rev = revision || 'HEAD';
    emit({ command: 'scanning', revision: rev });

    try {
      if (repositoryId === 'default') {
        await handleReady();
      }

      const submitRes = await apiFetch(`${apiPrefix}/api/v1/scans`, {
        method: 'POST',
        body: JSON.stringify({
          repository_id: repositoryId,
          revision: rev,
          reuse_completed: true,
        }),
        signal: controller.signal,
      });
      const submitData = await submitRes.json().catch(() => ({}));
      if (!submitRes.ok) {
        const msg = submitData?.error?.message || submitData?.detail || `Scan failed (${submitRes.status})`;
        emit({ command: 'error', message: msg });
        return;
      }

      const scanId = submitData.scan_id;
      lastScanId = scanId;

      if (submitData.status !== 'completed') {
        while (!controller.signal.aborted) {
          const stRes = await apiFetch(`${apiPrefix}/api/v1/scans/${scanId}`, { signal: controller.signal });
          const st = await stRes.json().catch(() => ({}));
          if (!stRes.ok) {
            emit({ command: 'error', message: st?.error?.message || `Failed to check scan status (${stRes.status})` });
            return;
          }
          emit({
            command: 'progress',
            message: st.phase ? `Phase: ${st.phase}` : 'Scanning repository…',
            percent: typeof st.progress_percent === 'number' ? st.progress_percent : null,
          });
          if (st.status === 'completed') break;
          if (st.status === 'failed' || st.status === 'timed_out') {
            emit({ command: 'error', message: st?.error?.message || `Scan ${st.status}` });
            return;
          }
          await new Promise((resolve) => setTimeout(resolve, 600));
        }
      }

      if (controller.signal.aborted) return;

      const resRes = await apiFetch(`${apiPrefix}/api/v1/scans/${scanId}/result`, { signal: controller.signal });
      const resultData = await resRes.json().catch(() => ({}));
      if (!resRes.ok) {
        emit({ command: 'error', message: resultData?.error?.message || `Failed to load scan result (${resRes.status})` });
        return;
      }

      const [fnRes, priRes, mlRes, healthRes, pilotRes] = await Promise.allSettled([
        apiFetch(`${apiPrefix}/api/v1/scans/${scanId}/functions?limit=500`, { signal: controller.signal }),
        apiFetch(`${apiPrefix}/api/v1/scans/${scanId}/review-priority`, { signal: controller.signal }),
        apiFetch(`${apiPrefix}/api/v1/scans/${scanId}/ml-ranking`, { signal: controller.signal }),
        apiFetch(`${apiPrefix}/api/v1/scans/${scanId}/code-health`, { signal: controller.signal }),
        apiFetch(`${apiPrefix}/api/v1/scans/${scanId}/pilot-scores`, { signal: controller.signal }),
      ]);

      if (fnRes.status === 'fulfilled' && fnRes.value.ok) {
        const fnJson = await fnRes.value.json().catch(() => null);
        if (fnJson?.items) resultData.functions = fnJson.items;
      }
      if (priRes.status === 'fulfilled' && priRes.value.ok) {
        const priJson = await priRes.value.json().catch(() => null);
        const mapped = mapReviewPriority(priJson);
        if (mapped) resultData.review_priority = mapped;
      }
      if (mlRes.status === 'fulfilled' && mlRes.value.ok) {
        const mlJson = await mlRes.value.json().catch(() => null);
        const mapped = mapMlRanking(mlJson);
        if (mapped) resultData.ml_ranking = mapped;
      }
      if (healthRes.status === 'fulfilled' && healthRes.value.ok) {
        const healthJson = await healthRes.value.json().catch(() => null);
        const mapped = mapCodeHealth(healthJson);
        if (mapped) resultData.code_health = mapped;
      }
      if (pilotRes.status === 'fulfilled' && pilotRes.value.ok) {
        const pilotJson = await pilotRes.value.json().catch(() => null);
        if (pilotJson?.scores) resultData.pilot_scores = pilotJson.scores;
      }

      lastResult = resultData;
      emit({ command: 'result', result: resultData });
    } catch (err: any) {
      if (err?.name === 'AbortError') return;
      emit({ command: 'error', message: err?.message || 'Failed to connect to GIRA backend service.' });
    }
  }

  async function handleSource(path: string): Promise<void> {
    if (!lastScanId) {
      emit({ command: 'sourceError', scanId: '', path, message: 'No active scan available.' });
      return;
    }
    try {
      const [srcRes, findRes] = await Promise.all([
        apiFetch(`${apiPrefix}/api/v1/scans/${lastScanId}/source?path=${encodeURIComponent(path)}`),
        apiFetch(`${apiPrefix}/api/v1/scans/${lastScanId}/findings?path=${encodeURIComponent(path)}`).catch(() => null),
      ]);
      const data = await srcRes.json().catch(() => ({}));
      if (!srcRes.ok) {
        emit({
          command: 'sourceError',
          scanId: lastScanId,
          path,
          message: data?.error?.message || `Unable to load source (${srcRes.status})`,
        });
        return;
      }
      let findings: any[] = [];
      if (findRes && findRes.ok) {
        const fJson = await findRes.json().catch(() => null);
        if (Array.isArray(fJson?.items)) findings = fJson.items;
      }
      emit({ command: 'source', scanId: lastScanId, path, content: data.content ?? '', findings });
    } catch (err: any) {
      emit({ command: 'sourceError', scanId: lastScanId, path, message: err?.message || 'Source request failed' });
    }
  }

  async function handleBugfixCandidates(): Promise<void> {
    if (!lastScanId) return;
    try {
      const res = await apiFetch(`${apiPrefix}/api/v1/scans/${lastScanId}/bugfix-candidates`);
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        emit({ command: 'labelsError', scanId: lastScanId, message: data?.error?.message || `Error ${res.status}` });
        return;
      }
      emit({ command: 'bugfixCandidates', scanId: lastScanId, candidates: data });
    } catch (err: any) {
      emit({ command: 'labelsError', scanId: lastScanId, message: err?.message || 'Failed to load candidates' });
    }
  }

  async function handleLabelCommit(commit: string, label: string | null): Promise<void> {
    try {
      const res = await apiFetch(`${apiPrefix}/api/v1/repository/bugfix-labels/${encodeURIComponent(commit)}`, {
        method: 'PUT',
        body: JSON.stringify({ label }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        emit({ command: 'labelError', commit, message: data?.error?.message || `Error ${res.status}` });
        return;
      }
      emit({
        command: 'labelSaved',
        scanId: lastScanId,
        commit,
        label: data.label ?? label,
        labeled_by: data.labeled_by ?? 'web-user',
      });
    } catch (err: any) {
      emit({ command: 'labelError', commit, message: err?.message || 'Failed to save label' });
    }
  }

  async function handleDefectProbability(): Promise<void> {
    if (!lastScanId) return;
    try {
      const res = await apiFetch(`${apiPrefix}/api/v1/scans/${lastScanId}/defect-probability`);
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        emit({
          command: 'defectProbabilityError',
          scanId: lastScanId,
          code: data?.error?.code || 'PROBABILITY_ERROR',
          message: data?.error?.message || `Error ${res.status}`,
          details: data?.error?.details || {},
        });
        return;
      }
      emit({ command: 'defectProbability', scanId: lastScanId, probability: data });
    } catch (err: any) {
      emit({
        command: 'defectProbabilityError',
        scanId: lastScanId,
        code: 'CONNECTION_FAILED',
        message: err?.message || 'Failed to compute defect probability',
        details: {},
      });
    }
  }

  function handleExportCsv(): void {
    const files: any[] = lastResult?.files ?? [];
    if (!files.length) {
      emit({ command: 'exportError', message: 'No scan rows available to export.' });
      return;
    }
    const headers = [
      'path',
      'loc',
      'added_lines',
      'deleted_lines',
      'churn',
      'touching_commits',
      'contributor_count',
      'max_complexity',
      'function_count',
    ];
    const lines = [
      headers.join(','),
      ...files.map((row) => headers.map((key) => csvCell(row[key])).join(',')),
    ];
    const blob = new Blob([lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const filename = `gira_report_${(lastResult?.revision || 'HEAD').replace(/[^a-zA-Z0-9._-]/g, '_')}.csv`;
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    emit({ command: 'exportDone', path: filename, rows: files.length });
  }

  function pickTopWarningFile(): string {
    const files: any[] = lastResult?.files ?? [];
    const healthFiles = lastResult?.code_health?.files ?? {};
    const withFindings = files.find((f) => (healthFiles[f.path]?.findings?.length ?? 0) > 0);
    if (withFindings) return withFindings.path;
    const highComplex = [...files].sort((a, b) => (b.max_complexity ?? 0) - (a.max_complexity ?? 0))[0];
    return highComplex?.path ?? files[0]?.path ?? '';
  }

  return {
    postMessage(message: unknown) {
      const msg = message as Record<string, any>;
      if (!msg || typeof msg.command !== 'string') return;

      switch (msg.command) {
        case 'ready':
          void handleReady();
          break;
        case 'browseFolder':
          void handleBrowseFolder();
          break;
        case 'selectLocalFolder':
          void handleSelectLocalFolder(String(msg.path || ''));
          break;
        case 'uploadZip':
          if (msg.file instanceof File) {
            void handleUploadZip(msg.file);
          }
          break;
        case 'importGithub':
          void handleImportGithub(String(msg.url || ''));
          break;
        case 'scan':
          void handleScan(String(msg.revision || 'HEAD'));
          break;
        case 'cancel':
          activeAbort?.abort();
          emit({ command: 'error', message: 'Scan cancelled.' });
          break;
        case 'source':
          void handleSource(String(msg.path || ''));
          break;
        case 'openFile': {
          const targetPath = String(msg.path || '');
          const targetLine = typeof msg.line === 'number' ? msg.line : 1;
          emit({ command: 'navigate', tab: 'inspection', path: targetPath, line: targetLine });
          if (targetPath) void handleSource(targetPath);
          break;
        }
        case 'codeWarnings': {
          const topFile = pickTopWarningFile();
          emit({ command: 'navigate', tab: 'inspection', path: topFile });
          if (topFile) void handleSource(topFile);
          break;
        }
        case 'bugfixCandidates':
          void handleBugfixCandidates();
          break;
        case 'labelCommit':
          void handleLabelCommit(String(msg.commit || ''), msg.label ?? null);
          break;
        case 'defectProbability':
          void handleDefectProbability();
          break;
        case 'exportCsv':
          handleExportCsv();
          break;
        case 'setToken': {
          const next = window.prompt('Enter GIRA Backend Session Token (Bearer token):', token);
          if (next !== null) {
            token = next.trim();
            try {
              if (token) localStorage.setItem(TOKEN_STORAGE_KEY, token);
              else localStorage.removeItem(TOKEN_STORAGE_KEY);
            } catch {
              // ignore storage errors
            }
            void handleReady();
          }
          break;
        }
        default:
          break;
      }
    },
  };
}
