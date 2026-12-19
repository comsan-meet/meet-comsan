/**
 * COMSAN Meeting System - Supabase Realtime & Persistence Adapter
 * Provides a 100% Socket.io-compatible interface over Supabase Realtime Channels & PostgreSQL
 */

(function () {
  class SupabaseSocketAdapter {
    constructor() {
      this.listeners = new Map();
      this.connected = false;
      this.realtimeSubscribed = false;
      this.supabase = null;
      this.channel = null;
      this.tableName = 'comsan_meeting_state';
      this.stateRowId = (window.OrgManager && typeof window.OrgManager.getActiveStateRowId === 'function')
        ? window.OrgManager.getActiveStateRowId()
        : 'current';
      this.channelName = (window.OrgManager && typeof window.OrgManager.getActiveChannelName === 'function')
        ? window.OrgManager.getActiveChannelName()
        : 'comsan-meeting-room';
      this.activeOrgId = (window.OrgManager && typeof window.OrgManager.getActiveOrgId === 'function')
        ? window.OrgManager.getActiveOrgId()
        : 'org_comsan';
      this.saveDebounceTimer = null;
      this.pendingStateToSave = null;
      this.attendanceTimer = null;
      this.pollInterval = null;
      this.lastSyncTimestamp = 0;
      this.lastSyncedUpdatedAt = null;
      this.lastSyncedMs = this.getPersistedSyncMs(this.stateRowId || 'current');
      this.lastLocalSaveAt = 0;
      this.lastAccountsRegistryUpdatedAt = null;
      this.lastAccountsRegistryMs = this.getPersistedSyncMs('accounts_registry');
      this.lastPollAt = 0;
      this.isSaving = false;
      this.isPolling = false;
      this.lastKnownProjects = [];
      window.supabaseSocketAdapter = this;
    }

    getPersistedSyncMs(rowId) {
      try {
        const raw = localStorage.getItem(`comsan_sync_ts_${String(rowId || 'current')}`);
        const n = Number(raw || 0);
        return Number.isFinite(n) && n > 0 ? n : 0;
      } catch (e) {
        return 0;
      }
    }

    setPersistedSyncMs(rowId, ms) {
      try {
        const n = Number(ms || 0);
        if (Number.isFinite(n) && n > 0) {
          localStorage.setItem(`comsan_sync_ts_${String(rowId || 'current')}`, String(n));
        }
      } catch (e) {}
    }

    parseTimestampMs(ts) {
      if (!ts) return 0;
      if (typeof ts === 'number') return ts;
      const ms = Date.parse(String(ts));
      return Number.isFinite(ms) ? ms : 0;
    }

    on(event, callback) {
      if (typeof callback !== 'function') return;
      if (!this.listeners.has(event)) {
        this.listeners.set(event, []);
      }
      this.listeners.get(event).push(callback);
    }

    off(event, callback) {
      if (!this.listeners.has(event)) return;
      if (!callback) {
        this.listeners.delete(event);
      } else {
        const arr = this.listeners.get(event).filter(fn => fn !== callback);
        this.listeners.set(event, arr);
      }
    }

    triggerLocal(event, payload) {
      if (this.hub && typeof this.hub.trigger === 'function') {
        this.hub.trigger(event, payload);
        return;
      }
      const handlers = this.listeners.get(event);
      if (Array.isArray(handlers)) {
        handlers.forEach(fn => {
          try { fn(payload); } catch (e) { console.error(`Error in listener for ${event}:`, e); }
        });
      }
    }

    emit(event, ...args) {
      let callback = null;
      let payload = undefined;

      if (args.length > 0 && typeof args[args.length - 1] === 'function') {
        callback = args.pop();
      }
      if (args.length > 0) {
        payload = args[0];
      }

      // 1. Process action locally through ActionReducer
      const currentState = (typeof window.appState === 'object' && window.appState) ? window.appState : {};
      
      const broadcastFn = (eventName, eventPayload) => {
        this.broadcastEvent(eventName, eventPayload);
      };

      if (typeof window.ActionReducer !== 'undefined' && typeof window.ActionReducer.applyAction === 'function') {
        const { state: newState, result, shouldPersist } = window.ActionReducer.applyAction(
          currentState,
          event,
          payload,
          broadcastFn
        );

        if (newState) {
          window.appState = newState;
          if (typeof window.saveLocalState === 'function') window.saveLocalState();
          if (typeof window.renderAll === 'function') window.renderAll();
        }

        // Return callback response immediately
        if (typeof callback === 'function') {
          callback(result);
        }

        // Persist to Supabase and broadcast state to all clients
        if (shouldPersist && this.supabase) {
          const accountEvents = new Set([
            'account:register',
            'account:linkKku',
            'account:unlinkKku',
            'user:saveClassSchedule',
            'user:updateSelfProfile',
            'user:updateAvatar',
            'user:linkNfcCard',
            'user:unlinkNfcCard',
            'admin:approveAccount',
            'admin:rejectAccount',
            'admin:deletePendingAccount',
            'admin:updateAccount',
            'admin:removeFromOrg',
            'admin:toggleAdminRole',
            'admin:toggleAccountStatus',
            'admin:deleteAccount',
            'admin:updateSystemVersion'
          ]);
          if (accountEvents.has(event)) {
            this.saveAccountsRegistryFromState(window.appState);
            this.scheduleSaveToSupabase(window.appState, true);
            if (event === 'admin:updateSystemVersion') {
              this.propagateGlobalVersionToAllOrgs(window.appState);
            }
          } else if (event === 'file:upload') {
            this.scheduleSaveToSupabase(window.appState, true);
          } else {
            this.scheduleSaveToSupabase(window.appState);
          }
          this.broadcastEvent('state:update', window.appState);
        }
      } else {
        console.warn('ActionReducer not available for action:', event);
        if (typeof callback === 'function') callback({ ok: false, message: 'Reducer unavailable' });
      }
    }

    broadcastEvent(eventName, eventPayload) {
      // Trigger locally
      this.triggerLocal(eventName, eventPayload);

      // Broadcast over Supabase Realtime channel
      if (this.channel) {
        try {
          let payloadToSend = eventPayload;
          if (eventName === 'state:update' && eventPayload) {
            payloadToSend = this.prepareStateForBroadcast(eventPayload);
          } else if (eventName === 'file:upload' && eventPayload) {
            if (eventPayload.dataUrl && typeof window.saveFileContentToCloud === 'function') {
              window.saveFileContentToCloud(eventPayload).catch(() => {});
            }
            if (eventPayload.dataUrl && eventPayload.dataUrl.length <= 150000) {
              payloadToSend = eventPayload;
            } else {
              payloadToSend = { ...eventPayload, dataUrl: null, hasContent: true };
            }
          } else if (eventName === 'file:delete' && eventPayload) {
            if (typeof window.deleteFileContentFromCloud === 'function') {
              window.deleteFileContentFromCloud(eventPayload).catch(() => {});
            }
          }
          this.channel.send({
            type: 'broadcast',
            event: eventName,
            payload: payloadToSend
          });
        } catch (e) {
          console.warn(`Supabase broadcast failed for ${eventName}:`, e);
        }
      }
    }

    prepareStateForBroadcast(state) {
      if (!state) return state;
      const clone = { ...state, activeStream: null };
      if (Array.isArray(clone.files)) {
        clone.files = clone.files.map(f => {
          if (f.dataUrl && f.dataUrl.length > 25000) {
            return { ...f, dataUrl: null, hasContent: true };
          }
          return f;
        });
      }
      if (Array.isArray(clone.chats)) {
        clone.chats = clone.chats.map(c => {
          if (c.mediaUrl && c.mediaUrl.length > 25000) {
            return { ...c, mediaUrl: null, hasMedia: true };
          }
          return c;
        });
      }
      if (Array.isArray(clone.chatLogs)) {
        clone.chatLogs = clone.chatLogs.map(l => {
          if (l.mediaUrl && l.mediaUrl.length > 25000) {
            return { ...l, mediaUrl: null, hasMedia: true };
          }
          return l;
        });
      }
      if (Array.isArray(clone.projects)) {
        const sampleIds = new Set(['PRJ-2569-01', 'PRJ-2568-02', 'PRJ-2569-03']);
        const u = [];
        const s = new Set();
        clone.projects.forEach(p => {
          if (p && p.id && !sampleIds.has(p.id) && !s.has(p.id)) {
            s.add(p.id);
            u.push(p);
          }
        });
        clone.projects = u;
      }
      return clone;
    }

    scheduleSaveToSupabase(state, immediate = false) {
      this.pendingStateToSave = state;
      if (this.saveDebounceTimer) clearTimeout(this.saveDebounceTimer);

      const delay = immediate ? 0 : 600;
      this.saveDebounceTimer = setTimeout(async () => {
        if (!this.pendingStateToSave || !this.supabase) return;
        const stateToSave = this.prepareStateForBroadcast(this.pendingStateToSave);
        this.pendingStateToSave = null;

        const merger = typeof window.mergeProjectsSafely === 'function' ? window.mergeProjectsSafely : null;
        const localProjects = (window.appState && Array.isArray(window.appState.projects)) ? window.appState.projects : (this.lastKnownProjects || []);
        const targetProjects = Array.isArray(stateToSave.projects) ? stateToSave.projects : [];
        const finalProjects = merger ? merger(localProjects, targetProjects) : (localProjects.length >= targetProjects.length ? localProjects : targetProjects);
        stateToSave.projects = finalProjects;
        this.lastKnownProjects = finalProjects;

        try {
          this.isSaving = true;
          this.lastLocalSaveAt = Date.now();
          const newUpdatedAt = new Date().toISOString();
          const { data: savedRow, error } = await this.supabase
            .from(this.tableName)
            .upsert({
              id: this.stateRowId || 'current',
              state: stateToSave,
              updated_at: newUpdatedAt
            })
            .select('updated_at')
            .maybeSingle();

          if (error) {
            console.error('Supabase state upsert error:', error);
          } else {
            const actualUpdatedAt = (savedRow && savedRow.updated_at) ? savedRow.updated_at : newUpdatedAt;
            this.lastSyncedUpdatedAt = actualUpdatedAt;
            this.lastSyncedMs = this.parseTimestampMs(actualUpdatedAt) || Date.now();
            this.lastSyncTimestamp = this.lastSyncedMs;
            this.setPersistedSyncMs(this.stateRowId || 'current', this.lastSyncedMs);
            this.lastLocalSaveAt = Date.now();
            this.updateCloudStatusBadge(true, 'ซิงค์ข้อมูลกับ Supabase แล้ว');
          }
        } catch (err) {
          console.error('Failed to save to Supabase:', err);
        } finally {
          this.isSaving = false;
        }
      }, delay);
    }

    async init(credentials) {
      if (!credentials || !credentials.url || !credentials.anonKey) {
        if (typeof window.SupabaseConfigManager !== 'undefined') {
          credentials = await window.SupabaseConfigManager.getCredentials();
        }
      }

      if (!credentials || !credentials.url || !credentials.anonKey) {
        console.warn('Supabase credentials missing.');
        this.updateCloudStatusBadge(false, 'ยังไม่ได้เชื่อมต่อ Supabase');
        return false;
      }

      if (typeof window.supabase === 'undefined' || typeof window.supabase.createClient !== 'function') {
        // Wait up to 5 seconds in case CDN script is still loading
        for (let i = 0; i < 50; i++) {
          await new Promise(r => setTimeout(r, 100));
          if (typeof window.supabase !== 'undefined' && typeof window.supabase.createClient === 'function') break;
        }
      }

      if (typeof window.supabase === 'undefined' || typeof window.supabase.createClient !== 'function') {
        console.error('Supabase JS library not loaded.');
        return false;
      }

      try {
        this.supabase = window.supabase.createClient(credentials.url, credentials.anonKey, {
          auth: {
            persistSession: true,
            autoRefreshToken: true,
            detectSessionInUrl: true
          }
        });
        window.comsanSupabaseClient = this.supabase;
        this.connected = true;

        // 1. Fetch initial active state from Supabase
        await this.syncInitialState();

        // 2. Setup Realtime Channel
        this.setupRealtimeChannel();

        // 3. Start local-only client-side attendance minute calculator (zero periodic server uploads!)
        this.startAttendanceTimer();

        // 4. Event-Driven Realtime ONLY: zero periodic polling while WebSocket is subscribed!
        //    Fallback polling only activates if Realtime disconnects or fails to subscribe within 8s.
        setTimeout(() => {
          if (!this.realtimeSubscribed && this.supabase) {
            this.startPolling();
          }
        }, 8000);

        // 5. Visibility listener: only catch up if Realtime dropped or tab slept > 60s
        if (typeof document !== 'undefined' && !this._hasVisibilityListener) {
          this._hasVisibilityListener = true;
          this._hiddenSince = 0;
          document.addEventListener('visibilitychange', () => {
            if (document.hidden) {
              this._hiddenSince = Date.now();
            } else if (this.supabase) {
              const sleptMs = this._hiddenSince ? (Date.now() - this._hiddenSince) : 0;
              this._hiddenSince = 0;
              if (!this.realtimeSubscribed || sleptMs > 60000) {
                this.pollRemoteState();
              }
            }
          });
        }

        this.updateCloudStatusBadge(true, 'เชื่อมต่อ Supabase สำเร็จ');
        return true;
      } catch (err) {
        console.error('Supabase initialization failed:', err);
        this.connected = false;
        this.updateCloudStatusBadge(false, 'เชื่อมต่อ Supabase ล้มเหลว');
        return false;
      }
    }

    startPolling() {
      // Never poll while Realtime WebSocket is live — pure event-driven updates only!
      if (this.realtimeSubscribed) {
        this.stopPolling();
        return;
      }
      if (this.pollInterval) clearInterval(this.pollInterval);
      // Emergency offline-WebSocket fallback only (every 15s, paused in background tabs)
      this.pollInterval = setInterval(() => {
        if (this.realtimeSubscribed) {
          this.stopPolling();
          return;
        }
        if (typeof document !== 'undefined' && document.hidden) return;
        this.pollRemoteState();
      }, 15000);
    }

    stopPolling() {
      if (this.pollInterval) {
        clearInterval(this.pollInterval);
        this.pollInterval = null;
      }
    }

    async pollRemoteState() {
      if (this.isPolling || this.isSaving || !this.supabase) return;
      if (typeof document !== 'undefined' && document.hidden) return;
      if (Date.now() - (this.lastLocalSaveAt || 0) < 2000) return;
      this.isPolling = true;
      this.lastPollAt = Date.now();
      try {
        await this.syncAccountsRegistry(false);

        const targetRowId = this.stateRowId || 'current';
        const { data, error } = await this.supabase
          .from(this.tableName)
          .select('updated_at')
          .eq('id', targetRowId)
          .maybeSingle();

        if (!error && data && data.updated_at) {
          const remoteMs = this.parseTimestampMs(data.updated_at);
          // Only download full state if remote timestamp is genuinely newer than our last synced timestamp
          if (remoteMs > (this.lastSyncedMs || 0) + 50) {
            const { data: full, error: fullErr } = await this.supabase
              .from(this.tableName)
              .select('state, updated_at')
              .eq('id', targetRowId)
              .maybeSingle();

            if (!fullErr && full && full.state) {
              this.lastSyncedUpdatedAt = full.updated_at;
              this.lastSyncedMs = this.parseTimestampMs(full.updated_at) || Date.now();
              this.lastSyncTimestamp = this.lastSyncedMs;
              this.setPersistedSyncMs(targetRowId, this.lastSyncedMs);

              // Preserve projects with safe merger
              const merger = typeof window.mergeProjectsSafely === 'function' ? window.mergeProjectsSafely : null;
              const localProjects = (window.appState && Array.isArray(window.appState.projects)) ? window.appState.projects : (this.lastKnownProjects || []);
              const incomingProjects = Array.isArray(full.state.projects) ? full.state.projects : [];
              const finalMerged = merger ? merger(localProjects, incomingProjects) : (localProjects.length >= incomingProjects.length ? localProjects : incomingProjects);
              full.state.projects = finalMerged;
              this.lastKnownProjects = finalMerged;

              // Preserve live attendance with safe merger (never overwrite active check-ins with stale data!)
              const userMerger = typeof window.mergeUsersAttendanceSafely === 'function' ? window.mergeUsersAttendanceSafely : null;
              const localUsers = (window.appState && Array.isArray(window.appState.users)) ? window.appState.users : [];
              const incomingUsers = Array.isArray(full.state.users) ? full.state.users : [];
              full.state.users = userMerger ? userMerger(localUsers, incomingUsers, full.state.meeting, full.state.deletedUserIds) : incomingUsers;

              // Preserve meeting history safely
              const histMerger = typeof window.mergeMeetingHistorySafely === 'function' ? window.mergeMeetingHistorySafely : null;
              const localHist = (window.appState && Array.isArray(window.appState.meetingHistory)) ? window.appState.meetingHistory : [];
              const incomingHist = Array.isArray(full.state.meetingHistory) ? full.state.meetingHistory : [];
              full.state.meetingHistory = histMerger ? histMerger(localHist, incomingHist) : incomingHist;

              if (typeof window.normalizeState === 'function') {
                window.appState = window.normalizeState(full.state);
              } else {
                window.appState = full.state;
              }
              if (typeof window.saveLocalState === 'function') window.saveLocalState();
              this.triggerLocal('state:update', window.appState);
              if (typeof window.renderAll === 'function') window.renderAll();
            }
          }
        }
      } catch (e) {
        // Ignore background polling glitches
      } finally {
        this.isPolling = false;
      }
    }

    async syncInitialState() {
      if (!this.supabase) return;
      try {
        // Refresh organizations registry first so activeOrg metadata is up to date
        if (window.OrgManager && typeof window.OrgManager.fetchOrganizationsFromCloud === 'function') {
          await window.OrgManager.fetchOrganizationsFromCloud();
          this.activeOrgId = window.OrgManager.getActiveOrgId();
          this.stateRowId = window.OrgManager.getActiveStateRowId();
          this.channelName = window.OrgManager.getActiveChannelName();
        }
        const targetRowId = this.stateRowId || 'current';
        this.lastSyncedMs = Math.max(this.lastSyncedMs || 0, this.getPersistedSyncMs(targetRowId));

        // Egress Optimization: Probe lightweight updated_at (~50 bytes) first!
        // If localStorage already has the exact same version, skip downloading the full JSON state.
        const hasValidLocalCache = Boolean(
          window.appState &&
          Array.isArray(window.appState.users) &&
          window.appState.users.length > 0 &&
          this.lastSyncedMs > 0
        );
        if (hasValidLocalCache) {
          const { data: meta, error: metaErr } = await this.supabase
            .from(this.tableName)
            .select('updated_at')
            .eq('id', targetRowId)
            .maybeSingle();
          if (metaErr) {
            console.error('Error checking initial state timestamp from Supabase:', metaErr);
            return;
          }
          if (meta && meta.updated_at) {
            const remoteMs = this.parseTimestampMs(meta.updated_at);
            if (remoteMs > 0 && remoteMs <= this.lastSyncedMs + 50) {
              await this.syncAccountsRegistry(false);
              if (typeof window.renderAll === 'function') window.renderAll();
              return;
            }
          }
        }

        const { data, error } = await this.supabase
          .from(this.tableName)
          .select('state, updated_at')
          .eq('id', targetRowId)
          .maybeSingle();

        if (error) {
          console.error('Error fetching initial state from Supabase:', error);
          return;
        }

        if (data && data.state) {
          this.lastSyncedUpdatedAt = data.updated_at || null;
          this.lastSyncedMs = this.parseTimestampMs(data.updated_at) || Date.now();
          this.lastSyncTimestamp = this.lastSyncedMs;
          this.setPersistedSyncMs(targetRowId, this.lastSyncedMs);

          // Preserve projects with safe merger
          const merger = typeof window.mergeProjectsSafely === 'function' ? window.mergeProjectsSafely : null;
          const localProjects = (window.appState && Array.isArray(window.appState.projects)) ? window.appState.projects : (this.lastKnownProjects || []);
          const incomingProjects = Array.isArray(data.state.projects) ? data.state.projects : [];
          const finalMerged = merger ? merger(localProjects, incomingProjects) : (localProjects.length >= incomingProjects.length ? localProjects : incomingProjects);
          data.state.projects = finalMerged;
          this.lastKnownProjects = finalMerged;

          // Preserve live attendance with safe merger (never overwrite active check-ins with stale data!)
          const userMerger = typeof window.mergeUsersAttendanceSafely === 'function' ? window.mergeUsersAttendanceSafely : null;
          const localUsers = (window.appState && Array.isArray(window.appState.users)) ? window.appState.users : [];
          const incomingUsers = Array.isArray(data.state.users) ? data.state.users : [];
          data.state.users = userMerger ? userMerger(localUsers, incomingUsers, data.state.meeting, data.state.deletedUserIds) : incomingUsers;

          // Preserve meeting history safely
          const histMerger = typeof window.mergeMeetingHistorySafely === 'function' ? window.mergeMeetingHistorySafely : null;
          const localHist = (window.appState && Array.isArray(window.appState.meetingHistory)) ? window.appState.meetingHistory : [];
          const incomingHist = Array.isArray(data.state.meetingHistory) ? data.state.meetingHistory : [];
          data.state.meetingHistory = histMerger ? histMerger(localHist, incomingHist) : incomingHist;

          if (typeof window.normalizeState === 'function') {
            window.appState = window.normalizeState(data.state);
          } else {
            window.appState = data.state;
          }
          if (typeof window.saveLocalState === 'function') window.saveLocalState();
          this.triggerLocal('state:update', window.appState);
          await this.syncAccountsRegistry(false);
          if (typeof window.renderAll === 'function') window.renderAll();
        } else {
          // Brand-new organization row: seed cleanly with isolated empty org state
          let stateToSeed = window.appState || {};
          if (targetRowId !== 'current' && window.OrgManager) {
            stateToSeed = window.OrgManager.buildFreshOrgState(window.OrgManager.getActiveOrg(), []);
            window.appState = typeof window.normalizeState === 'function' ? window.normalizeState(stateToSeed) : stateToSeed;
          }
          const seedUpdatedAt = new Date().toISOString();
          this.lastSyncedUpdatedAt = seedUpdatedAt;
          this.lastSyncedMs = this.parseTimestampMs(seedUpdatedAt);
          this.lastSyncTimestamp = this.lastSyncedMs;
          this.setPersistedSyncMs(targetRowId, this.lastSyncedMs);
          await this.supabase.from(this.tableName).upsert({
            id: targetRowId,
            state: window.appState || stateToSeed,
            updated_at: seedUpdatedAt
          });
          await this.syncAccountsRegistry(false);
          if (typeof window.saveLocalState === 'function') window.saveLocalState();
          this.triggerLocal('state:update', window.appState);
          if (typeof window.renderAll === 'function') window.renderAll();
        }
      } catch (err) {
        console.error('Sync initial state failed:', err);
      }
    }

    applyAccountsRegistryToState(reg) {
      if (!reg || typeof reg !== 'object' || !window.appState) return false;
      window._globalAccountsRegistry = reg;
      const state = window.appState;
      const activeOrgId = this.activeOrgId || (window.OrgManager ? window.OrgManager.getActiveOrgId() : 'org_comsan');
      const isComsanOrg = activeOrgId === 'org_comsan';

      const deletedSet = new Set([
        ...(Array.isArray(state.deletedUserIds) ? state.deletedUserIds : []),
        ...(Array.isArray(reg.deletedAccountIds) ? reg.deletedAccountIds : [])
      ].map(String));

      const userMap = new Map();
      (Array.isArray(state.users) ? state.users : []).forEach(u => {
        if (u && u.id && !deletedSet.has(String(u.id))) userMap.set(String(u.id), { ...u });
      });

      const hasAccessToActiveOrg = (acc) => {
        if (window.OrgManager && typeof window.OrgManager.userHasOrgAccess === 'function') {
          return window.OrgManager.userHasOrgAccess(acc, activeOrgId);
        }
        return isComsanOrg;
      };

      const profileFields = (acc, existing = null) => {
        const out = {
          id: acc.id,
          email: acc.email || '',
          authProvider: acc.authProvider || 'legacy',
          authUid: acc.authUid || '',
          avatarUrl: acc.avatarUrl || '',
          nfcUid: acc.nfcUid || (existing?.nfcUid || ''),
          nfcLinkedAt: acc.nfcLinkedAt || (existing?.nfcLinkedAt || null),
          firstName: acc.firstName || '',
          lastName: acc.lastName || '',
          nickname: acc.nickname || acc.firstName || '',
          studentId: acc.studentId || '',
          year: acc.year || '',
          major: acc.major || '',
          position: acc.position || 'สมาชิกชมรม',
          password: acc.password || '',
          accountStatus: acc.accountStatus || 'APPROVED',
          isAdmin: Boolean(acc.isAdmin),
          orgAccess: Array.isArray(acc.orgAccess) && acc.orgAccess.length > 0 ? [...acc.orgAccess] : ['org_comsan'],
          createdAt: acc.createdAt,
          approvedAt: acc.approvedAt,
          accountUpdatedAt: Number(acc.accountUpdatedAt || 0)
        };
        if (Array.isArray(acc.adminOrgs)) out.adminOrgs = [...acc.adminOrgs];
        else if (existing && Array.isArray(existing.adminOrgs)) out.adminOrgs = [...existing.adminOrgs];

        if (acc.orgPositions && typeof acc.orgPositions === 'object') out.orgPositions = { ...acc.orgPositions };
        else if (existing && existing.orgPositions && typeof existing.orgPositions === 'object') out.orgPositions = { ...existing.orgPositions };

        if (acc.orgMemberIds && typeof acc.orgMemberIds === 'object') out.orgMemberIds = { ...acc.orgMemberIds };
        else if (existing && existing.orgMemberIds && typeof existing.orgMemberIds === 'object') out.orgMemberIds = { ...existing.orgMemberIds };

        if (acc.orgMemberNums && typeof acc.orgMemberNums === 'object') out.orgMemberNums = { ...acc.orgMemberNums };
        else if (existing && existing.orgMemberNums && typeof existing.orgMemberNums === 'object') out.orgMemberNums = { ...existing.orgMemberNums };

        const accSchedTs = Number(acc.classSchedule?.updatedAt || 0);
        const exSchedTs = Number(existing?.classSchedule?.updatedAt || 0);
        if (accSchedTs >= exSchedTs && acc.classSchedule) {
          out.classSchedule = JSON.parse(JSON.stringify(acc.classSchedule));
        } else if (existing && existing.classSchedule) {
          out.classSchedule = JSON.parse(JSON.stringify(existing.classSchedule));
        }
        return out;
      };

      (Array.isArray(reg.approvedAccounts) ? reg.approvedAccounts : []).forEach(acc => {
        if (!acc || !acc.id || deletedSet.has(String(acc.id))) return;
        const allowedHere = hasAccessToActiveOrg(acc);
        const existing = userMap.get(String(acc.id));
        if (allowedHere) {
          if (!existing) {
            userMap.set(String(acc.id), {
              ...profileFields(acc, null),
              checkedIn: false,
              checkInTimeStr: '-',
              checkInTimestamp: null,
              isLate: false,
              isLeave: false,
              leaveReason: '',
              attendedMinutes: 0,
              raiseHandCount: 0,
              note: '',
              noteSubmitted: false,
              filePermission: 'NONE',
              streamPermission: 'NONE'
            });
          } else if (Number(acc.accountUpdatedAt || 0) >= Number(existing.accountUpdatedAt || 0)) {
            // Preserve this org's local attendance/meeting state while updating global account profile/access/schedule
            userMap.set(String(acc.id), { ...existing, ...profileFields(acc, existing) });
          } else {
            // Even when existing.accountUpdatedAt is newer, still pull a newer classSchedule if registry has one
            const accSchedTs = Number(acc.classSchedule?.updatedAt || 0);
            const exSchedTs = Number(existing.classSchedule?.updatedAt || 0);
            if (accSchedTs > exSchedTs && acc.classSchedule) {
              userMap.set(String(acc.id), { ...existing, classSchedule: JSON.parse(JSON.stringify(acc.classSchedule)) });
            }
          }
        } else if (!isComsanOrg && existing) {
          // Remove user from non-default org roster if their access to this org was revoked
          userMap.delete(String(acc.id));
        }
      });

      const mergedUsers = Array.from(userMap.values());
      const allApprovedEmails = new Set([
        ...mergedUsers.map(u => String(u.email || '').trim().toLowerCase()),
        ...(Array.isArray(reg.approvedAccounts) ? reg.approvedAccounts.map(u => String(u?.email || '').trim().toLowerCase()) : [])
      ].filter(Boolean));
      const pendingList = (Array.isArray(reg.pendingAccounts) ? reg.pendingAccounts : []).filter(p => {
        if (!p || !p.id || deletedSet.has(String(p.id))) return false;
        const em = String(p.email || '').trim().toLowerCase();
        if (em && allApprovedEmails.has(em)) return false;
        return true;
      });

      state.users = mergedUsers;
      state.pendingAccounts = pendingList;
      state.deletedUserIds = Array.from(deletedSet).slice(-300);

      // Sync global systemVersion & release notes across all organizations
      const regVerTs = Number(reg.versionUpdatedAt || 0);
      const localVerTs = Number(state.versionUpdatedAt || 0);
      if (reg.systemVersion && regVerTs >= localVerTs) {
        state.systemVersion = String(reg.systemVersion).trim();
        if (reg.versionNotes) state.versionNotes = reg.versionNotes;
        state.versionUpdatedAt = regVerTs || Date.now();
        try {
          localStorage.setItem('comsan_global_system_version', JSON.stringify({
            systemVersion: state.systemVersion,
            versionNotes: state.versionNotes || null,
            versionUpdatedAt: state.versionUpdatedAt
          }));
        } catch (e) {}
      }

      try { localStorage.setItem('comsan_deleted_user_ids', JSON.stringify(state.deletedUserIds)); } catch (e) {}
      if (typeof window.saveLocalState === 'function') window.saveLocalState(true);
      if (typeof window.updateAdminSidebarBadges === 'function') window.updateAdminSidebarBadges(state);
      return true;
    }

    async syncAccountsRegistry(force = false) {
      if (!this.supabase) return;
      try {
        this.lastAccountsRegistryMs = Math.max(this.lastAccountsRegistryMs || 0, this.getPersistedSyncMs('accounts_registry'));
        const hasLocalRegistry = Boolean(window._globalAccountsRegistry && Array.isArray(window._globalAccountsRegistry.approvedAccounts));
        if (!force && hasLocalRegistry && this.lastAccountsRegistryMs > 0) {
          // Lightweight timestamp-only probe (~50 bytes) — never download full JSON unless actually updated!
          const { data: meta, error: metaErr } = await this.supabase
            .from(this.tableName)
            .select('updated_at')
            .eq('id', 'accounts_registry')
            .maybeSingle();
          if (metaErr || !meta || !meta.updated_at) return;
          const remoteMs = this.parseTimestampMs(meta.updated_at);
          if (remoteMs <= (this.lastAccountsRegistryMs || 0) + 50) return;
        }

        const { data, error } = await this.supabase
          .from(this.tableName)
          .select('state, updated_at')
          .eq('id', 'accounts_registry')
          .maybeSingle();
        if (!error && data && data.state) {
          const remoteMs = this.parseTimestampMs(data.updated_at);
          if (force || !hasLocalRegistry || remoteMs > (this.lastAccountsRegistryMs || 0) + 50) {
            this.lastAccountsRegistryUpdatedAt = data.updated_at;
            this.lastAccountsRegistryMs = remoteMs || Date.now();
            this.setPersistedSyncMs('accounts_registry', this.lastAccountsRegistryMs);
            this.applyAccountsRegistryToState(data.state);
            if (typeof window.renderAdminAccountsManager === 'function') window.renderAdminAccountsManager(true);
          }
        }
      } catch (e) {}
    }

    async saveAccountsRegistryFromState(state) {
      if (!this.supabase || !state) return;
      try {
        // Merge with existing cloud registry so saving from a secondary org never drops accounts from other orgs
        const { data: existingRow } = await this.supabase
          .from(this.tableName)
          .select('state')
          .eq('id', 'accounts_registry')
          .maybeSingle();
        const existingReg = (existingRow && existingRow.state && typeof existingRow.state === 'object') ? existingRow.state : {};

        const deletedSet = new Set([
          ...(Array.isArray(existingReg.deletedAccountIds) ? existingReg.deletedAccountIds : []),
          ...(Array.isArray(state.deletedUserIds) ? state.deletedUserIds : [])
        ].map(String));

        const accMap = new Map();
        (Array.isArray(existingReg.approvedAccounts) ? existingReg.approvedAccounts : []).forEach(u => {
          if (u && u.id && !deletedSet.has(String(u.id))) accMap.set(String(u.id), { ...u });
        });
        (Array.isArray(state.users) ? state.users : []).forEach(u => {
          if (!u || !u.id || deletedSet.has(String(u.id))) return;
          const isManaged = Boolean(
            u.email || u.authUid || u.isAdmin || u.accountStatus === 'SUSPENDED' ||
            (Array.isArray(u.orgAccess) && u.orgAccess.length > 0) ||
            Array.isArray(u.adminOrgs) ||
            (u.orgPositions && Object.keys(u.orgPositions).length > 0) ||
            (u.orgMemberNums && Object.keys(u.orgMemberNums).length > 0) ||
            (u.classSchedule && u.classSchedule.updatedAt) ||
            Number(u.accountUpdatedAt || 0) > 0
          );
          if (!isManaged) return;
          const prev = accMap.get(String(u.id));
          if (!prev || Number(u.accountUpdatedAt || 0) >= Number(prev.accountUpdatedAt || 0)) {
            const merged = { ...(prev || {}), ...u };
            // Always keep whichever classSchedule has the newest updatedAt
            const prevSchedTs = Number(prev?.classSchedule?.updatedAt || 0);
            const curSchedTs = Number(u.classSchedule?.updatedAt || 0);
            if (prevSchedTs > curSchedTs && prev?.classSchedule) {
              merged.classSchedule = JSON.parse(JSON.stringify(prev.classSchedule));
            }
            accMap.set(String(u.id), merged);
          } else if (prev) {
            const prevSchedTs = Number(prev.classSchedule?.updatedAt || 0);
            const curSchedTs = Number(u.classSchedule?.updatedAt || 0);
            if (curSchedTs > prevSchedTs && u.classSchedule) {
              accMap.set(String(u.id), { ...prev, classSchedule: JSON.parse(JSON.stringify(u.classSchedule)) });
            }
          }
        });

        const approvedAccounts = Array.from(accMap.values());
        const approvedEmails = new Set(approvedAccounts.map(u => String(u.email || '').trim().toLowerCase()).filter(Boolean));
        const pendingAccounts = (Array.isArray(state.pendingAccounts) ? state.pendingAccounts : []).filter(p => {
          if (!p || !p.id || deletedSet.has(String(p.id))) return false;
          const em = String(p.email || '').trim().toLowerCase();
          if (em && approvedEmails.has(em)) return false;
          return true;
        });

        const regVerTs = Number(existingReg.versionUpdatedAt || 0);
        const stateVerTs = Number(state.versionUpdatedAt || 0);
        const useStateVer = Boolean(state.systemVersion) && (stateVerTs >= regVerTs || !existingReg.systemVersion);

        const regState = {
          pendingAccounts,
          approvedAccounts,
          deletedAccountIds: Array.from(deletedSet).slice(-300),
          systemVersion: useStateVer ? state.systemVersion : (existingReg.systemVersion || '2.0.1'),
          versionNotes: useStateVer ? (state.versionNotes || null) : (existingReg.versionNotes || null),
          versionUpdatedAt: Math.max(regVerTs, stateVerTs)
        };
        const updatedAt = new Date().toISOString();
        const { error } = await this.supabase.from(this.tableName).upsert({
          id: 'accounts_registry',
          state: regState,
          updated_at: updatedAt
        });
        if (!error) {
          this.lastAccountsRegistryUpdatedAt = updatedAt;
          this.lastAccountsRegistryMs = this.parseTimestampMs(updatedAt) || Date.now();
          this.setPersistedSyncMs('accounts_registry', this.lastAccountsRegistryMs);
          window._globalAccountsRegistry = regState;
          this.broadcastEvent('accounts:update', regState);
        }
      } catch (e) {
        console.error('saveAccountsRegistryFromState failed:', e);
      }
    }

    async propagateGlobalVersionToAllOrgs(state) {
      if (!this.supabase || !state || !state.systemVersion) return;
      try {
        const orgs = (window.OrgManager && typeof window.OrgManager.getOrganizations === 'function')
          ? window.OrgManager.getOrganizations()
          : [];
        const currentRow = this.stateRowId || 'current';
        const ver = String(state.systemVersion).trim();
        const notes = state.versionNotes || null;
        const verTs = Number(state.versionUpdatedAt || Date.now());

        for (const org of orgs) {
          if (!org || !org.id) continue;
          const rowId = org.stateRowId || (org.id === 'org_comsan' ? 'current' : `org_state_${org.id}`);
          if (rowId === currentRow) continue;

          try {
            const { data: rowData } = await this.supabase
              .from(this.tableName)
              .select('state')
              .eq('id', rowId)
              .maybeSingle();
            const existingState = (rowData && rowData.state && typeof rowData.state === 'object')
              ? { ...rowData.state }
              : (window.OrgManager && typeof window.OrgManager.buildFreshOrgState === 'function'
                  ? window.OrgManager.buildFreshOrgState(org, Array.isArray(state.users) ? state.users : [])
                  : null);
            if (!existingState) continue;

            existingState.systemVersion = ver;
            existingState.versionNotes = notes;
            existingState.versionUpdatedAt = verTs;

            const updatedAt = new Date().toISOString();
            const { error: upErr } = await this.supabase
              .from(this.tableName)
              .upsert({
                id: rowId,
                state: existingState,
                updated_at: updatedAt
              });
            if (!upErr) {
              const lsKey = org.id === 'org_comsan' ? 'COMSAN_HYBRID_STATE_V5' : `COMSAN_ORG_STATE_${org.id}_V5`;
              try { localStorage.setItem(lsKey, JSON.stringify(existingState)); } catch (e2) {}
              this.setPersistedSyncMs(rowId, this.parseTimestampMs(updatedAt) || Date.now());
            }
          } catch (orgErr) {
            console.warn(`propagateGlobalVersionToAllOrgs failed for ${rowId}:`, orgErr);
          }
        }
      } catch (err) {
        console.error('propagateGlobalVersionToAllOrgs error:', err);
      }
    }

    setupRealtimeChannel() {
      if (!this.supabase) return;

      const myId = window.currentUserId || ('guest_' + Math.random().toString(36).slice(2, 8));

      this.channel = this.supabase.channel(this.channelName, {
        config: {
          presence: { key: myId },
          broadcast: { self: false }
        }
      });

      // Handle Broadcast events from other devices
      const broadcastEvents = [
        'state:update',
        'accounts:update',
        'alert:raiseHand',
        'notify:chat',
        'notify:event',
        'random:spin',
        'user:statusNote',
        'stream:permission',
        'file:permission',
        'file:upload',
        'file:delete',
        'stream:frameUpdate',
        'stream:stopped',
        'stream:forceStop'
      ];

      broadcastEvents.forEach(evt => {
        this.channel.on('broadcast', { event: evt }, ({ payload }) => {
          if (evt === 'accounts:update' && payload) {
            this.lastAccountsRegistryMs = Date.now();
            this.applyAccountsRegistryToState(payload);
            if (typeof window.renderAdminAccountsManager === 'function') window.renderAdminAccountsManager(true);
            if (typeof window.renderAll === 'function') window.renderAll();
          } else if (evt === 'state:update' && payload) {
            // Merge files to preserve local full dataUrl if broadcast omitted it
            if (Array.isArray(payload.files) && window.appState && Array.isArray(window.appState.files)) {
              payload.files.forEach(pf => {
                if (!pf.dataUrl) {
                  const existing = window.appState.files.find(ef => ef.id === pf.id);
                  if (existing && existing.dataUrl) pf.dataUrl = existing.dataUrl;
                }
              });
            }
            // Merge chats and chatLogs to preserve local full mediaUrl if broadcast omitted it
            if (Array.isArray(payload.chats) && window.appState && Array.isArray(window.appState.chats)) {
              payload.chats.forEach(pc => {
                if (!pc.mediaUrl) {
                  const existing = window.appState.chats.find(ec => String(ec.id) === String(pc.id));
                  if (existing && existing.mediaUrl) pc.mediaUrl = existing.mediaUrl;
                }
              });
            }
            if (Array.isArray(payload.chatLogs) && window.appState && Array.isArray(window.appState.chatLogs)) {
              payload.chatLogs.forEach(pl => {
                if (!pl.mediaUrl) {
                  const existing = window.appState.chatLogs.find(el => String(el.id) === String(pl.id));
                  if (existing && existing.mediaUrl) pl.mediaUrl = existing.mediaUrl;
                }
              });
            }
            // Merge projects so broadcast never wipes out local projects
            const merger = typeof window.mergeProjectsSafely === 'function' ? window.mergeProjectsSafely : null;
            const localProjects = (window.appState && Array.isArray(window.appState.projects)) ? window.appState.projects : (this.lastKnownProjects || []);
            const incomingProjects = Array.isArray(payload.projects) ? payload.projects : [];
            const finalMerged = merger ? merger(localProjects, incomingProjects) : (localProjects.length >= incomingProjects.length ? localProjects : incomingProjects);
            payload.projects = finalMerged;
            this.lastKnownProjects = finalMerged;

            // Merge users & meeting history safely so broadcast never wipes classSchedule/orgPositions/attendance
            const userMerger = typeof window.mergeUsersAttendanceSafely === 'function' ? window.mergeUsersAttendanceSafely : null;
            const localUsers = (window.appState && Array.isArray(window.appState.users)) ? window.appState.users : [];
            const incomingUsers = Array.isArray(payload.users) ? payload.users : [];
            if (userMerger) {
              payload.users = userMerger(localUsers, incomingUsers, payload.meeting, payload.deletedUserIds);
            }
            const histMerger = typeof window.mergeMeetingHistorySafely === 'function' ? window.mergeMeetingHistorySafely : null;
            const localHist = (window.appState && Array.isArray(window.appState.meetingHistory)) ? window.appState.meetingHistory : [];
            const incomingHist = Array.isArray(payload.meetingHistory) ? payload.meetingHistory : [];
            if (histMerger) {
              payload.meetingHistory = histMerger(localHist, incomingHist);
            }

            if (typeof window.normalizeState === 'function') {
              window.appState = window.normalizeState(payload);
            } else {
              window.appState = payload;
            }
            if (typeof window.saveLocalState === 'function') window.saveLocalState(true);
            if (typeof window.renderAll === 'function') window.renderAll();
          } else if (evt === 'file:upload' && payload) {
            const state = window.appState;
            if (state) {
              state.files = Array.isArray(state.files) ? state.files : [];
              const idx = state.files.findIndex(f => f.id === payload.id);
              if (idx !== -1) {
                state.files[idx] = payload;
              } else {
                state.files.push(payload);
              }
              if (typeof window.saveLocalState === 'function') window.saveLocalState();
              if (typeof window.renderFileDropSection === 'function') window.renderFileDropSection();
            }
          } else if (evt === 'file:delete' && payload) {
            const state = window.appState;
            if (state && Array.isArray(state.files)) {
              state.files = state.files.filter(f => f.id !== payload);
              if (typeof window.saveLocalState === 'function') window.saveLocalState();
              if (typeof window.renderFileDropSection === 'function') window.renderFileDropSection();
            }
          } else if (evt === 'googleDrive:config' && payload) {
            const state = window.appState;
            if (state) {
              state.googleDrive = payload;
              if (typeof window.saveLocalState === 'function') window.saveLocalState();
              if (typeof window.renderFileDropSection === 'function') window.renderFileDropSection();
            }
          } else if (evt === 'user:statusNote' && payload) {
            const state = window.appState;
            if (state && Array.isArray(state.users)) {
              const u = state.users.find(user => user.id === payload.userId);
              if (u) {
                u.statusNote = typeof payload.statusNote === 'string' ? payload.statusNote.trim().slice(0, 60) : '';
                u.statusNoteUpdatedAt = u.statusNote ? (payload.updatedAt || Date.now()) : null;
                if (typeof window.saveLocalState === 'function') window.saveLocalState();
                if (typeof window.renderAll === 'function') window.renderAll();
              }
            }
          } else if (evt === 'stream:permission' && payload) {
            const state = window.appState;
            if (state && Array.isArray(state.users)) {
              const u = state.users.find(user => user.id === payload.userId);
              if (u) {
                u.streamPermission = payload.status || 'NONE';
                if (payload.status !== 'APPROVED') {
                  if (state.activeStream && (state.activeStream.streamerId === payload.userId || !state.activeStream.streamerId)) {
                    state.activeStream = null;
                  }
                  if (payload.userId === window.currentUserId) {
                    if (typeof stopMediaTracksOnly === 'function') stopMediaTracksOnly();
                    if (window.streamInterval) {
                      clearInterval(window.streamInterval);
                      window.streamInterval = null;
                    }
                    window.currentStreamMode = null;
                    const indicator = document.getElementById('liveStreamActiveIndicator');
                    if (indicator) indicator.classList.add('hidden');
                  }
                }
                if (typeof window.saveLocalState === 'function') window.saveLocalState();
                if (typeof window.renderAll === 'function') window.renderAll();
                if (typeof window.renderStreamSection === 'function') window.renderStreamSection();
              }
            }
          } else if (evt === 'stream:stopped') {
            if (window.localMediaStream || window.streamInterval || window.currentStreamMode) {
              if (typeof stopMediaTracksOnly === 'function') stopMediaTracksOnly();
              if (window.streamInterval) {
                clearInterval(window.streamInterval);
                window.streamInterval = null;
              }
              window.currentStreamMode = null;
              const indicator = document.getElementById('liveStreamActiveIndicator');
              if (indicator) indicator.classList.add('hidden');
            }
            if (window.appState) {
              window.appState.activeStream = null;
            }
            if (typeof window.clearStreamViewerScreens === 'function') {
              window.clearStreamViewerScreens();
            }
            if (typeof window.renderStreamSection === 'function') {
              window.renderStreamSection();
            }
          } else if (evt === 'stream:forceStop') {
            if (typeof stopMediaTracksOnly === 'function') stopMediaTracksOnly();
            if (window.streamInterval) {
              clearInterval(window.streamInterval);
              window.streamInterval = null;
            }
            window.currentStreamMode = null;
            const indicator = document.getElementById('liveStreamActiveIndicator');
            if (indicator) indicator.classList.add('hidden');
            if (window.appState) {
              window.appState.activeStream = null;
            }
            if (typeof window.clearStreamViewerScreens === 'function') {
              window.clearStreamViewerScreens();
            }
            if (typeof window.renderAll === 'function') window.renderAll();
            if (typeof window.renderStreamSection === 'function') window.renderStreamSection();
          } else if (evt === 'file:permission' && payload) {
            const state = window.appState;
            if (state && Array.isArray(state.users)) {
              const u = state.users.find(user => user.id === payload.userId);
              if (u) {
                u.filePermission = payload.status || 'NONE';
                if (typeof window.saveLocalState === 'function') window.saveLocalState();
                if (typeof window.renderAll === 'function') window.renderAll();
                if (typeof window.renderFileDropSection === 'function') window.renderFileDropSection();
              }
            }
          }
          this.triggerLocal(evt, payload);
        });
      });

      // Presence for online count
      this.channel.on('presence', { event: 'sync' }, () => {
        const presenceState = this.channel.presenceState();
        const activeCount = Object.keys(presenceState).length || 1;
        this.triggerLocal('clients:count', activeCount);
      });

      // Egress Optimization: Use lightweight Realtime Broadcast ('state:update', 'accounts:update', 'orgs:update')
      // instead of full-row postgres_changes listeners (which previously duplicated multi-MB row JSON on every write).
      this.channel.on('broadcast', { event: 'orgs:update' }, (msg) => {
        const list = msg?.payload?.organizations;
        if (Array.isArray(list) && window.OrgManager && typeof window.OrgManager.saveOrganizations === 'function') {
          window.OrgManager.saveOrganizations(list);
          if (typeof window.renderActiveOrgBranding === 'function') window.renderActiveOrgBranding();
          if (typeof window.renderAdminOrganizationsCard === 'function') window.renderAdminOrganizationsCard();
          if (typeof window.renderAdminAccountsManager === 'function') window.renderAdminAccountsManager(true);
        }
      });

      // Subscribe to channel (Pure Event-Driven: stops polling immediately once WebSocket is live!)
      this.channel.subscribe(async (status) => {
        this.realtimeSubscribed = (status === 'SUBSCRIBED');
        if (status === 'SUBSCRIBED') {
          this.stopPolling();
          await this.channel.track({
            userId: myId,
            role: window.currentRole || 'USER',
            onlineAt: new Date().toISOString()
          });
        } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
          this.startPolling();
        }
      });
    }

    startAttendanceTimer() {
      if (this.attendanceTimer) clearInterval(this.attendanceTimer);

      // Pure local calculation every 60s (NO periodic server writes or broadcasts!)
      this.attendanceTimer = setInterval(() => {
        const state = window.appState;
        if (!state || !state.meeting || !state.meeting.isStarted || state.meeting.isEnded) return;
        if (typeof document !== 'undefined' && document.hidden) return;
        if (typeof isMeetingBeforeScheduledTime === 'function' && isMeetingBeforeScheduledTime(state.meeting)) {
          return;
        }

        const nowMs = Date.now();
        let changed = false;

        (state.users || []).forEach(u => {
          if (u.checkedIn && !u.isLeave) {
            if (!u.checkInTimestamp) u.checkInTimestamp = state.meeting.startedAtMs || nowMs;
            const baseTime = Math.max(u.checkInTimestamp, state.meeting.startedAtMs || u.checkInTimestamp);
            const mins = Math.max(1, Math.floor((nowMs - baseTime) / 60000));
            if (u.attendedMinutes !== mins) {
              u.attendedMinutes = mins;
              changed = true;
            }
          }
        });

        if (changed) {
          if (typeof window.saveLocalState === 'function') window.saveLocalState();
          // Update local elapsed display without pushing or broadcasting full state to server
          const me = (state.users || []).find(u => u && u.id === window.currentUserId);
          const statMinEl = document.getElementById('profileStatAttendedMinutes');
          if (me && statMinEl) statMinEl.textContent = `${me.attendedMinutes || 0} นาที`;
        }
      }, 60000);
    }

    updateCloudStatusBadge(isConnected, message) {
      const badges = document.querySelectorAll('.supabase-status-badge');
      badges.forEach(badge => {
        if (isConnected) {
          badge.className = 'supabase-status-badge inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20';
          badge.innerHTML = `<span class="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse"></span><span>Supabase เชื่อมต่อแล้ว</span>`;
          badge.title = message || 'เชื่อมต่อ Supabase Realtime & Database เรียบร้อย';
        } else {
          badge.className = 'supabase-status-badge inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20 cursor-pointer';
          badge.innerHTML = `<span class="w-1.5 h-1.5 rounded-full bg-amber-500"></span><span>ออฟไลน์ / รอตั้งค่า Supabase</span>`;
          badge.title = message || 'คลิกเพื่อตั้งค่าการเชื่อมต่อ Supabase';
        }
      });
    }
  }

  window.SupabaseSocketAdapter = SupabaseSocketAdapter;

  // =========================================================================
  // INDEXEDDB CLIENT-SIDE FILE CACHE (Zero Data Loss)
  // =========================================================================
  const ComsanFileStore = {
    dbPromise: null,
    getDB() {
      if (!this.dbPromise) {
        this.dbPromise = new Promise((resolve) => {
          if (typeof indexedDB === 'undefined') return resolve(null);
          try {
            const req = indexedDB.open('ComsanMeetingFilesDB', 1);
            req.onupgradeneeded = (e) => {
              const db = e.target.result;
              if (!db.objectStoreNames.contains('files')) {
                db.createObjectStore('files', { keyPath: 'id' });
              }
            };
            req.onsuccess = () => resolve(req.result);
            req.onerror = () => resolve(null);
          } catch (e) {
            resolve(null);
          }
        });
      }
      return this.dbPromise;
    },
    async save(fileObj) {
      if (!fileObj || !fileObj.id || !fileObj.dataUrl) return false;
      try {
        const db = await this.getDB();
        if (!db) return false;
        return new Promise((resolve) => {
          try {
            const tx = db.transaction('files', 'readwrite');
            const store = tx.objectStore('files');
            store.put({
              id: fileObj.id,
              name: fileObj.name,
              size: fileObj.size,
              type: fileObj.type,
              dataUrl: fileObj.dataUrl,
              uploadedAt: fileObj.uploadedAt || Date.now()
            });
            tx.oncomplete = () => resolve(true);
            tx.onerror = () => resolve(false);
            tx.onabort = () => resolve(false);
          } catch (e) {
            resolve(false);
          }
        });
      } catch (e) {
        return false;
      }
    },
    async get(fileId) {
      if (!fileId) return null;
      try {
        const db = await this.getDB();
        if (!db) return null;
        return new Promise((resolve) => {
          try {
            const tx = db.transaction('files', 'readonly');
            const store = tx.objectStore('files');
            const req = store.get(fileId);
            req.onsuccess = () => resolve(req.result || null);
            req.onerror = () => resolve(null);
          } catch (e) {
            resolve(null);
          }
        });
      } catch (e) {
        return null;
      }
    },
    async delete(fileId) {
      if (!fileId) return false;
      try {
        const db = await this.getDB();
        if (!db) return false;
        return new Promise((resolve) => {
          try {
            const tx = db.transaction('files', 'readwrite');
            const store = tx.objectStore('files');
            store.delete(fileId);
            tx.oncomplete = () => resolve(true);
            tx.onerror = () => resolve(false);
            tx.onabort = () => resolve(false);
          } catch (e) {
            resolve(false);
          }
        });
      } catch (e) {
        return false;
      }
    }
  };
  window.ComsanFileStore = ComsanFileStore;

  // =========================================================================
  // SUPABASE ACCESS RESOLVER (Client + Direct REST API Fail-Safe)
  // =========================================================================
  async function resolveSupabaseAccess() {
    let sb = (window.supabaseSocketAdapter && window.supabaseSocketAdapter.supabase)
      || (window.socket && window.socket.supabase)
      || (window.socket && window.socket.engine && window.socket.engine.supabase)
      || null;

    let creds = null;
    if (typeof SupabaseConfigManager !== 'undefined') {
      try {
        creds = await SupabaseConfigManager.getCredentials();
      } catch (e) {}
    }
    if (!creds || !creds.isConfigured) {
      if (window.COMSAN_SUPABASE_CONFIG && window.COMSAN_SUPABASE_CONFIG.url) {
        creds = window.COMSAN_SUPABASE_CONFIG;
      }
    }
    if (!sb && creds && (creds.url || creds.supabaseUrl) && (creds.anonKey || creds.supabaseKey)) {
      const url = creds.url || creds.supabaseUrl;
      const anonKey = creds.anonKey || creds.supabaseKey;
      if (window.supabase && typeof window.supabase.createClient === 'function') {
        try {
          sb = window.supabase.createClient(url, anonKey);
        } catch (e) {}
      }
    }
    return { sb, creds };
  }

  // =========================================================================
  // SAVE FILE CONTENT TO CLOUD (Supabase Upsert + Direct REST POST Fallback)
  // =========================================================================
  window.saveFileContentToCloud = async function(fileObj) {
    if (!fileObj || !fileObj.id) return false;
    // Google Drive files do not store binary data in Supabase!
    if (fileObj.storageType === 'GOOGLE_DRIVE' || fileObj.driveUrl || fileObj.driveFileId || !fileObj.dataUrl) {
      return true;
    }

    // 1. Cache in IndexedDB first
    if (window.ComsanFileStore) {
      try { await window.ComsanFileStore.save(fileObj); } catch (e) {}
    }

    try {
      const { sb, creds } = await resolveSupabaseAccess();

      // Method 1: Supabase JS Client
      if (sb) {
        try {
          const { error } = await sb
            .from('comsan_meeting_state')
            .upsert({
              id: `file:${fileObj.id}`,
              state: {
                id: fileObj.id,
                name: fileObj.name,
                size: fileObj.size,
                type: fileObj.type,
                dataUrl: fileObj.dataUrl,
                uploadedAt: fileObj.uploadedAt || Date.now()
              },
              updated_at: new Date().toISOString()
            });
          if (!error) return true;
          console.warn('sb.upsert failed, falling back to direct REST fetch:', error);
        } catch (sbErr) {
          console.warn('sb.upsert exception, falling back to direct REST fetch:', sbErr);
        }
      }

      // Method 2: Direct REST API fetch fail-safe
      if (creds && (creds.url || creds.supabaseUrl)) {
        const url = (creds.url || creds.supabaseUrl).replace(/\/$/, '');
        const key = creds.anonKey || creds.supabaseKey;
        const res = await fetch(`${url}/rest/v1/comsan_meeting_state`, {
          method: 'POST',
          headers: {
            'apikey': key,
            'Authorization': `Bearer ${key}`,
            'Content-Type': 'application/json',
            'Prefer': 'resolution=merge-duplicates'
          },
          body: JSON.stringify({
            id: `file:${fileObj.id}`,
            state: {
              id: fileObj.id,
              name: fileObj.name,
              size: fileObj.size,
              type: fileObj.type,
              dataUrl: fileObj.dataUrl,
              uploadedAt: fileObj.uploadedAt || Date.now()
            },
            updated_at: new Date().toISOString()
          })
        });
        if (res.ok) return true;
        console.warn('Direct REST saveFileContentToCloud status:', res.status);
      }
    } catch (e) {
      console.warn('saveFileContentToCloud error:', e);
    }
    return false;
  };

  // =========================================================================
  // DELETE FILE CONTENT FROM CLOUD
  // =========================================================================
  window.deleteFileContentFromCloud = async function(fileId) {
    if (!fileId) return;
    if (window.ComsanFileStore) {
      try { await window.ComsanFileStore.delete(fileId); } catch (e) {}
    }
    try {
      const { sb, creds } = await resolveSupabaseAccess();
      if (sb) {
        try {
          await sb
            .from('comsan_meeting_state')
            .delete()
            .eq('id', `file:${fileId}`);
        } catch (e) {}
      }
      if (creds && (creds.url || creds.supabaseUrl)) {
        const url = (creds.url || creds.supabaseUrl).replace(/\/$/, '');
        const key = creds.anonKey || creds.supabaseKey;
        await fetch(`${url}/rest/v1/comsan_meeting_state?id=eq.file%3A${encodeURIComponent(fileId)}`, {
          method: 'DELETE',
          headers: {
            'apikey': key,
            'Authorization': `Bearer ${key}`
          }
        }).catch(() => {});
      }
    } catch (e) {
      console.warn('deleteFileContentFromCloud error:', e);
    }
  };

  // =========================================================================
  // FETCH FILE CONTENT FROM CLOUD (IndexedDB Cache -> Dedicated Row -> REST Fallback)
  // =========================================================================
  window.fetchFileContentFromCloud = async function(fileId) {
    if (!fileId) return null;
    try {
      // 1. Check if local memory already has dataUrl or is Google Drive
      if (window.appState && Array.isArray(window.appState.files)) {
        const memF = window.appState.files.find(item => item.id === fileId);
        if (memF && (memF.driveUrl || memF.driveFileId)) return null;
        if (memF && memF.dataUrl) return memF.dataUrl;
      }

      // 2. Check IndexedDB local cache
      if (window.ComsanFileStore) {
        try {
          const cached = await window.ComsanFileStore.get(fileId);
          if (cached && cached.dataUrl) {
            if (window.appState && Array.isArray(window.appState.files)) {
              const localF = window.appState.files.find(item => item.id === fileId);
              if (localF) {
                localF.dataUrl = cached.dataUrl;
                localF.hasContent = true;
              }
            }
            return cached.dataUrl;
          }
        } catch (e) {}
      }

      const { sb, creds } = await resolveSupabaseAccess();

      // Method 1: Supabase JS client select
      if (sb) {
        try {
          const { data: fileRow, error: fileErr } = await sb
            .from('comsan_meeting_state')
            .select('state')
            .eq('id', `file:${fileId}`)
            .maybeSingle();

          if (!fileErr && fileRow && fileRow.state && fileRow.state.dataUrl) {
            const dUrl = fileRow.state.dataUrl;
            if (window.appState && Array.isArray(window.appState.files)) {
              const localF = window.appState.files.find(item => item.id === fileId);
              if (localF) {
                localF.dataUrl = dUrl;
                localF.hasContent = true;
              }
            }
            if (window.ComsanFileStore) {
              window.ComsanFileStore.save({ id: fileId, dataUrl: dUrl }).catch(() => {});
            }
            return dUrl;
          }
        } catch (sbErr) {
          console.warn('sb.select exception, fallback to direct REST:', sbErr);
        }
      }

      // Method 2: Direct REST fetch fail-safe
      if (creds && (creds.url || creds.supabaseUrl)) {
        const url = (creds.url || creds.supabaseUrl).replace(/\/$/, '');
        const key = creds.anonKey || creds.supabaseKey;
        const resp = await fetch(`${url}/rest/v1/comsan_meeting_state?id=eq.file%3A${encodeURIComponent(fileId)}&select=state`, {
          headers: {
            'apikey': key,
            'Authorization': `Bearer ${key}`
          }
        });
        if (resp.ok) {
          const rows = await resp.json();
          if (rows && rows[0] && rows[0].state && rows[0].state.dataUrl) {
            const dUrl = rows[0].state.dataUrl;
            if (window.appState && Array.isArray(window.appState.files)) {
              const localF = window.appState.files.find(item => item.id === fileId);
              if (localF) {
                localF.dataUrl = dUrl;
                localF.hasContent = true;
              }
            }
            if (window.ComsanFileStore) {
              window.ComsanFileStore.save({ id: fileId, dataUrl: dUrl }).catch(() => {});
            }
            return dUrl;
          }
        }
      }

      // Method 3: Fallback check active org main state row
      if (sb) {
        const activeRowId = (window.OrgManager && typeof window.OrgManager.getActiveStateRowId === 'function')
          ? window.OrgManager.getActiveStateRowId()
          : 'current';
        const { data: mainData } = await sb
          .from('comsan_meeting_state')
          .select('state')
          .eq('id', activeRowId)
          .maybeSingle();

        if (mainData && mainData.state && Array.isArray(mainData.state.files)) {
          const remoteF = mainData.state.files.find(item => item.id === fileId);
          if (remoteF && remoteF.dataUrl) {
            const dUrl = remoteF.dataUrl;
            if (window.appState && Array.isArray(window.appState.files)) {
              const localF = window.appState.files.find(item => item.id === fileId);
              if (localF) {
                localF.dataUrl = dUrl;
                localF.hasContent = true;
              }
            }
            return dUrl;
          }
        }
      }
    } catch (e) {
      console.warn('fetchFileContentFromCloud error:', e);
    }
    return null;
  };

  // =========================================================================
  // SUPABASE STORAGE MEDIA OFFLOAD (CDN-Cached Public Bucket 'comsan-media')
  // Moves avatars, org logos, onboarding slides off Postgres JSON to cut DB Egress!
  // Gracefully falls back to compressed DataURL if bucket is unavailable or offline.
  // =========================================================================
  const STORAGE_BUCKET = 'comsan-media';

  function dataUrlToBlob(dataUrl) {
    const parts = String(dataUrl || '').split(',');
    if (parts.length < 2) return null;
    const mimeMatch = parts[0].match(/data:([^;]+);base64/i);
    const mime = mimeMatch ? mimeMatch[1] : 'image/jpeg';
    const bin = atob(parts[1]);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return { blob: new Blob([bytes], { type: mime }), mime };
  }

  function mimeToExt(mime) {
    const m = String(mime || '').toLowerCase();
    if (m.includes('png')) return 'png';
    if (m.includes('webp')) return 'webp';
    if (m.includes('gif')) return 'gif';
    if (m.includes('svg')) return 'svg';
    return 'jpg';
  }

  window.ComsanStorage = {
    bucket: STORAGE_BUCKET,
    async uploadDataUrl(dataUrl, folder = 'misc', fileBaseName = '') {
      if (!dataUrl || typeof dataUrl !== 'string' || !dataUrl.startsWith('data:')) {
        return dataUrl;
      }
      const cfg = window.COMSAN_SUPABASE_CONFIG;
      if (!cfg || !cfg.url || !cfg.anonKey) return dataUrl;
      try {
        const parsed = dataUrlToBlob(dataUrl);
        if (!parsed || !parsed.blob) return dataUrl;
        const cleanFolder = String(folder || 'misc').replace(/[^a-zA-Z0-9/_-]/g, '');
        const cleanBase = String(fileBaseName || `img_${Date.now()}`).replace(/[^a-zA-Z0-9_-]/g, '_');
        const ext = mimeToExt(parsed.mime);
        const objectPath = `${cleanFolder}/${cleanBase}.${ext}`;
        const baseUrl = cfg.url.replace(/\/$/, '');
        const uploadUrl = `${baseUrl}/storage/v1/object/${STORAGE_BUCKET}/${objectPath}`;

        const ctrl = typeof AbortController === 'function' ? new AbortController() : null;
        const timer = ctrl ? setTimeout(() => ctrl.abort(), 6000) : null;
        try {
          const resp = await fetch(uploadUrl, {
            method: 'POST',
            headers: {
              apikey: cfg.anonKey,
              Authorization: `Bearer ${cfg.anonKey}`,
              'Content-Type': parsed.mime,
              'x-upsert': 'true',
              'cache-control': '31536000'
            },
            body: parsed.blob,
            signal: ctrl ? ctrl.signal : undefined
          });
          if (resp.ok) {
            // Return CDN-cached public URL with cache-buster for immediate refresh
            return `${baseUrl}/storage/v1/object/public/${STORAGE_BUCKET}/${objectPath}?t=${Date.now()}`;
          }
        } finally {
          if (timer) clearTimeout(timer);
        }
      } catch (e) {
        // Fallback silently to compressed dataUrl so uploads never break
      }
      return dataUrl;
    }
  };

})();
