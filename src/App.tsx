import { useEffect, useRef, useState, useCallback, lazy, Suspense, type FormEvent, type ReactNode, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import HCaptcha from '@hcaptcha/react-hcaptcha';
import {
  Activity, Archive, ArrowDownToLine, ArrowRight, Bell, Bot, Building2, CalendarClock, Check, CheckCircle2, CheckCheck,
  CircleAlert, ClipboardList, Cloud, FileCheck2, FileSpreadsheet, FileText, Filter, Flame,
  Gauge, HelpCircle, Home, Info, LoaderCircle, LockKeyhole, LogOut, MapPin, Menu, MessageCircle, MoreHorizontal,
  Search, Send, Settings, ShieldCheck, Sparkles, X, RefreshCw, Eye, EyeOff, BadgeCheck, Clock3, ListChecks, CirclePause, RotateCcw, User, UserX, PanelLeftClose, PanelLeftOpen,
  PanelRightClose, PanelRightOpen, Zap,
  Plus, Pause, Play, Trash2, Pencil, KeyRound, CalendarDays, ChevronLeft, ChevronRight, Square, XCircle
} from 'lucide-react';
import { Link, Navigate, Route, Routes, useLocation, useNavigate, useParams } from 'react-router-dom';
import { api, formatArea, formatDate, statusTone, type Building, type BuildingDetail, type Dashboard, type DashboardProcess, type DocumentItem, type FenixAccountRequest, type OfficialRequestPaymentsResponse, type OfficialRequestSummaryResponse, type RequesterProjectDetailsResponse, type ProcessDetail, type ProcessMenuFilter, type ProcessMenuFilters, type ProcessMenuKey, type RequesterProfileResponse, type RequesterSurveysResponse, type RequesterSurvey, type FenixProcessAction } from './types';
import {
  type DraftAiAssistantResponse,
  generateLocalAiAssistantFallback,
  INITIAL_EMPTY_DRAFT
} from './draftAiHelper';

const ProjectDraftModal = lazy(() => import('./ProjectDraftModal').then((m) => ({ default: m.ProjectDraftModal })));
const OdooIntegration = lazy(() => import('./OdooIntegration').then((m) => ({ default: m.OdooIntegration })));
const BuildingUploadDocuments = lazy(() => import('./BuildingUploadDocuments').then((m) => ({ default: m.BuildingUploadDocuments })));
import { downloadExcelReport, type ExcelCell } from './excel';
import fireStationHero from './assets/fire-station-hero.webp';
import { WordCarouselLoader, SkeletonBlock, BuildingDrawerSkeleton, TableRowsSkeleton } from './WordCarouselLoader';

const logo = <span className="brand-mark"><Flame size={21} strokeWidth={2.5} /></span>;

function ExcelExportButton({ filename, sheetName, columns, rows }: { filename: string; sheetName: string; columns: string[]; rows: ExcelCell[][] }) {
  return <button type="button" className="button button-outline excel-export-button" onClick={() => downloadExcelReport({ filename, sheetName, columns, rows })}><FileSpreadsheet size={15} /> Exportar Excel</button>;
}

function Landing() {
  const [demoLoading, setDemoLoading] = useState(false);
  const navigate = useNavigate();
  async function enterDemo() {
    setDemoLoading(true);
    try { await api('/api/auth/demo', { method: 'POST' }); navigate('/painel'); }
    catch { setDemoLoading(false); }
  }
  return <main className="landing">
    <nav className="public-nav wrap">
      <Link to="/" className="brand">{logo}<span>Fênix <b>Painel</b></span></Link>
      <div className="public-links"><a href="#recursos">Recursos</a><a href="#como-funciona">Como funciona</a><a href="#seguranca">Segurança</a></div>
      <Link className="button button-teal button-sm" to="/entrar">Acessar painel <ArrowRight size={15} /></Link>
    </nav>
    <section className="hero wrap">
      <div className="hero-copy">
        <div className="eyebrow"><span className="eyebrow-dot" /> ACOMPANHAMENTO INTELIGENTE DE EDIFICAÇÕES</div>
        <h1>Acompanhe edificações,<br />projetos <em>e aprovações</em><br />do Corpo de Bombeiros.</h1>
        <p>O Fênix Painel centraliza as informações das edificações e dos processos de segurança contra incêndio, com visão clara do status, prazos e próximas ações.</p>
        <div className="hero-actions">
          <Link className="button button-teal" to="/entrar">Acessar painel <ArrowRight size={17} /></Link>
          <button className="button button-outline-light" onClick={enterDemo} disabled={demoLoading}>{demoLoading ? <LoaderCircle className="spin" size={16} /> : <Eye size={16} />} Ver demonstração</button>
        </div>
        <div className="hero-notes"><span><Activity size={16} /> Atualização automática</span><span><Sparkles size={16} /> IA com contexto</span><span><ShieldCheck size={16} /> Acesso Fênix</span></div>
      </div>
      <div className="hero-visual">
        <img className="hero-photo" src={fireStationHero} alt="Quartel de bombeiros moderno na Bahia, com viatura no pátio" />
        <div className="hero-ai"><span className="ai-icon"><Sparkles size={17} /></span><span><b>Resumo inteligente</b><small>A IA destaca o que precisa da sua atenção.</small></span><ArrowRight size={17} /></div>
      </div>
    </section>
    <section className="landing-features wrap" id="recursos">
      <div className="feature"><span><Building2 size={19} /></span><div><b>Edificações e processos</b><small>Uma visão organizada por imóvel, protocolo e etapa.</small></div></div>
      <div className="feature"><span><RefreshCw size={19} /></span><div><b>Atualização recorrente</b><small>Sincronização planejada a cada 30 minutos.</small></div></div>
      <div className="feature"><span><Sparkles size={19} /></span><div><b>IA que explica o contexto</b><small>Entenda pendências usando os dados do processo.</small></div></div>
    </section>
    <section className="landing-bottom" id="como-funciona"><div className="wrap bottom-content"><div><div className="eyebrow eyebrow-dark">ACESSO INTEGRADO</div><h2>Entre com sua conta<br />do Fênix.</h2><p>Sem novo cadastro. O acesso é validado pelo sistema Fênix e protegido com hCaptcha.</p></div><div className="bottom-steps"><div><b>01</b><span><strong>Conecte</strong><small>Use seu usuário e senha do Fênix.</small></span></div><div><b>02</b><span><strong>Acompanhe</strong><small>Veja edificações, processos e atualizações.</small></span></div><div><b>03</b><span><strong>Entenda</strong><small>Peça à IA para explicar dados e etapas.</small></span></div></div></div></section>
    <footer className="public-footer wrap" id="seguranca"><Link to="/" className="brand">{logo}<span>Fênix <b>Painel</b></span></Link><span>Uma camada de acompanhamento para os processos do CBMBA.</span><span className="footer-security"><LockKeyhole size={14} /> Acesso validado pelo Fênix</span></footer>
  </main>;
}

function LoginProgress({ stage, completed, failed, syncWarning }: { stage: number; completed: number[]; failed: boolean; syncWarning: boolean }) {
  const steps = ['Abrindo conexão HTTPS com o Fênix', 'Preparando a sessão de autenticação', 'Enviando credenciais protegidas por HTTPS e token hCaptcha', 'Fênix validando credenciais e hCaptcha', 'Acesso aprovado pelo Fênix', 'Carregando edificações e processos', 'Painel pronto'];
  const activeStage = Math.max(0, Math.min(stage, steps.length - 1));
  const doneCount = completed.length;
  return <section className={`login-progress ${failed ? 'login-progress-failed' : ''}`} aria-live="polite" aria-label="Etapas de autenticação">
    <div className="login-progress-heading"><b>{failed ? 'Não foi possível concluir o acesso' : stage === 6 ? 'Acesso aprovado' : 'Acompanhando seu acesso'}</b><span>{failed ? 'Revise os dados ou tente novamente' : `${Math.min(doneCount, steps.length)} de ${steps.length} etapas`}</span></div>
    <div className="login-progress-track"><i style={{ width: `${Math.min(100, doneCount / steps.length * 100)}%` }} /></div>
    <ol>{steps.map((label, index) => {
      const isDone = completed.includes(index) && !(failed && index === activeStage);
      const isCurrent = index === activeStage && !isDone && !failed;
      return <li key={label} className={isDone ? 'done' : isCurrent ? 'current' : failed && index === activeStage ? 'failed' : ''}>
        <span className="login-step-icon">{isDone ? <Check size={13} /> : isCurrent ? <LoaderCircle size={13} className="spin" /> : failed && index === activeStage ? <CircleAlert size={13} /> : index + 1}</span><span>{label}</span>
      </li>;
    })}</ol>
    {syncWarning && <small className="login-sync-warning">Acesso aprovado. A primeira sincronização não terminou; você pode atualizar os dados dentro do painel.</small>}
  </section>;
}

function Login() {
  const navigate = useNavigate();
  const [siteKey, setSiteKey] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [token, setToken] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [loginInProgress, setLoginInProgress] = useState(false);
  const [error, setError] = useState('');
  const [loginStage, setLoginStage] = useState(-1);
  const [loginCompleted, setLoginCompleted] = useState<number[]>([]);
  const [loginSyncWarning, setLoginSyncWarning] = useState(false);
  const captchaRef = useRef<HCaptcha>(null);
  useEffect(() => { api<{ hcaptchaSiteKey: string }>('/api/config').then((r) => setSiteKey(r.hcaptchaSiteKey)).catch(() => setError('Não foi possível carregar a tela de acesso.')); }, []);
  async function submit(event: FormEvent) {
    event.preventDefault(); setError('');
    if (!token) { setError('Conclua a verificação do hCaptcha para continuar.'); return; }
    setLoading(true); setLoginInProgress(true); setLoginStage(-1); setLoginCompleted([]); setLoginSyncWarning(false);
    const progressId = crypto.randomUUID();
    const poller = window.setInterval(() => {
      void api<{ stage: number; completedStages: number[]; syncWarning?: boolean }>(`/api/auth/login/progress/${progressId}`).then((progress) => {
        setLoginStage((current) => Math.max(current, progress.stage));
        setLoginCompleted((current) => [...new Set([...current, ...progress.completedStages])]);
        if (progress.syncWarning) setLoginSyncWarning(true);
      }).catch(() => undefined);
    }, 300);
    try {
      const result = await api<{ syncWarning?: boolean }>('/api/auth/login', { method: 'POST', body: JSON.stringify({ email, password, hcaptchaToken: token, progressId }) });
      if (result.syncWarning) setLoginSyncWarning(true);
      window.clearInterval(poller); setLoginStage(6); setLoginCompleted([0, 1, 2, 3, 4, 5, 6]);
      await new Promise((resolve) => window.setTimeout(resolve, 700));
      navigate('/painel');
    }
    catch (e) {
      window.clearInterval(poller);
      const message = e instanceof Error ? e.message : 'Falha ao entrar.';
      setError(message); setToken(''); captchaRef.current?.resetCaptcha();
      const progress = await api<{ stage: number; completedStages: number[]; syncWarning?: boolean }>(`/api/auth/login/progress/${progressId}`).catch(() => null);
      if (progress) { setLoginStage(progress.stage); setLoginCompleted(progress.completedStages); }
    }
    finally { setLoading(false); setLoginInProgress(false); }
  }
  async function demo() { setLoading(true); try { await api('/api/auth/demo', { method: 'POST' }); navigate('/painel'); } finally { setLoading(false); } }
  return <main className="login-page">
    <section className="login-brand-panel"><Link to="/" className="brand brand-light">{logo}<span>Fênix <b>Painel</b></span></Link><div className="login-brand-copy"><div className="eyebrow"><span className="eyebrow-dot" /> CONEXÃO OFICIAL</div><h1>Acesse com suas<br />credenciais do Fênix</h1><p>Utilize o mesmo usuário e senha que já usa no sistema Fênix do Corpo de Bombeiros. Não é necessário criar um novo cadastro.</p><div className="login-benefits"><span><ShieldCheck /> Acesso integrado e seguro</span><span><BadgeCheck /> Seus dados já existentes no Fênix</span><span><LockKeyhole /> Sem cadastro adicional</span></div></div></section>
    <section className="login-form-panel"><div className="login-form-wrap"><div className="login-heading"><span className="form-kicker">BEM-VINDO(A)</span><h2>Entrar no Fênix Painel</h2><p>Informe suas credenciais do sistema Fênix.</p></div>
      <form onSubmit={submit} className="login-form"><label>E-mail<div className="input-icon"><span>@</span><input type="text" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="seu.email@exemplo.gov.br" required /></div></label><label>Senha<div className="input-icon"><LockKeyhole size={16} /><input type={showPassword ? 'text' : 'password'} autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Sua senha do Fênix" required /><button type="button" className="input-trailing" onClick={() => setShowPassword(!showPassword)} aria-label={showPassword ? 'Ocultar senha' : 'Mostrar senha'}>{showPassword ? <EyeOff size={16} /> : <Eye size={16} />}</button></div></label>
      <div className="captcha-wrap">{siteKey && <HCaptcha ref={captchaRef} sitekey={siteKey} onVerify={(value) => setToken(value)} onExpire={() => setToken('')} onError={() => setError('Não foi possível validar o hCaptcha. Tente novamente.')} />}</div>
      {error && <div className="form-error"><CircleAlert size={16} /> {error}</div>}
      {(loginInProgress || (loginStage >= 0 && Boolean(error))) && <LoginProgress stage={loginStage} completed={loginCompleted} failed={Boolean(error)} syncWarning={loginSyncWarning} />}
      <button className="button button-teal button-wide" type="submit" disabled={loading || !siteKey}>{loading ? <><LoaderCircle size={16} className="spin" /> Validando acesso...</> : <>Entrar com Fênix <ArrowRight size={16} /></>}</button>
      <div className="secure-note"><LockKeyhole size={14} /><span>Suas credenciais são enviadas ao Fênix para autenticação. O Fênix Painel não armazena sua senha.</span></div>
      <div className="login-divider"><span>ou</span></div><button type="button" className="button button-outline button-wide" onClick={demo} disabled={loading}><Eye size={16} /> Explorar ambiente de demonstração</button>
      </form><p className="login-privacy">Não é necessário criar um novo cadastro.</p>
    </div></section>
  </main>;
}

type NavItem = { label: string; icon: typeof Home; path?: string };
type UserNotification = { id: number; buildingId: string | null; processId: string | null; title: string; message: string; createdAt: string; readAt: string | null; sourceAccountName?: string | null; sourceAccountPaused?: boolean };
type RenewalRecord = { id: string; buildingId: string; buildingReference: string; municipality: string; sourceAccountName?: string | null; sourceConnectionId?: string | null; sourceAccountPaused?: boolean; protocol: string; type: string; status: string; stage: string; homologatedAt: string; renewalAt: string; monthsUntilRenewal: number; daysUntilRenewal: number; severity: 'normal' | 'attention' | 'urgent' | 'overdue'; urgency: 'current' | 'next' | 'upcoming' | 'later'; disposition: 'archived' | 'lost' | null };
type SapMigrationRecord = { id: string; sourceAccountKey: string; projectNumber: string; requestNumber: string; sapProtocol: string; status: string; createdAt?: string; updatedAt?: string; account?: string; sourceAccountName?: string; linkedProcessId?: string | null };
type RemanejamentoRecord = { id: string; sourceAccountKey: string; requestNumber: string; protocolNumber: string; reference?: string; municipality?: string; totalArea?: number | null; status: string; account?: string; sourceAccountName?: string; linkedProcessId?: string | null };
type SapMigrationDetail = { id: string; status: string; sapProtocol: string; projectNumber: string; requestNumber: string; protocolNumber: string; createdAt: string | null; updatedAt: string | null; documents: Array<{ id: string; name: string; type: string; createdAt: string | null; updatedAt: string | null }> };
type RemanejamentoDetail = { id: string; status: string; requestNumber: string; protocolNumber: string; reference: string; municipality: string; totalArea: number | null; documents: Array<{ id: string; name: string; type: string; slug: string }> };
type ServiceDetailTarget = { kind: 'sap-migrations' | 'remanejamentos'; sourceAccountKey: string; id: string };
const navItems: NavItem[] = [
  { label: 'Visão geral', icon: Home, path: '/painel' },
  { label: 'Cadastrar no Fênix', icon: Plus, path: '/painel?view=register' },
  { label: 'Edificações', icon: Building2, path: '/painel?view=buildings' },
  { label: 'Em Análise', icon: ClipboardList, path: '/painel?view=analysis' },
  { label: 'Notificados', icon: FileCheck2, path: '/painel?view=notified' },
  { label: 'Parados', icon: CirclePause, path: '/painel?view=stopped' },
  { label: 'AVCBs e CLCBs', icon: ShieldCheck, path: '/painel?view=certificates' },
  { label: 'Projetos (ACP)', icon: FileText, path: '/painel?view=projects' },
  { label: 'Renovações', icon: CalendarClock, path: '/painel?view=renewals' },
  { label: 'Consultas', icon: Search, path: '/painel?view=sync' }
];

const DEFAULT_PROCESS_MENU_FILTERS: ProcessMenuFilters = {
  analysis: { typeTerms: [], stageTerms: ['análise'], join: 'all' },
  notified: { typeTerms: [], stageTerms: ['notific'], join: 'all' },
  stopped: { typeTerms: [], stageTerms: ['rascunho de protocolo', 'pendente de documentação', 'pendente de encaminhamento'], join: 'all' },
  certificates: { typeTerms: ['avcb', 'clcb', 'certific'], stageTerms: [], join: 'all' },
  projects: { typeTerms: ['projeto'], stageTerms: [], join: 'all' }
};
const PROCESS_MENU_LABELS: Record<ProcessMenuKey, string> = {
  analysis: 'Em Análise', notified: 'Notificados', stopped: 'Parados', certificates: 'AVCBs e CLCBs', projects: 'Projetos (ACP)'
};
function normalizeMenuTerm(value: string) { return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLocaleLowerCase('pt-BR'); }
function matchesProcessMenuFilter(process: DashboardProcess, filter: ProcessMenuFilter) {
  const type = normalizeMenuTerm(process.type);
  const stage = normalizeMenuTerm(`${process.status} ${process.stage}`);
  const matchesType = filter.typeTerms.length ? filter.typeTerms.some((term) => type.includes(normalizeMenuTerm(term))) : null;
  const matchesStage = filter.stageTerms.length ? filter.stageTerms.some((term) => stage.includes(normalizeMenuTerm(term))) : null;
  const groups = [matchesType, matchesStage].filter((value): value is boolean => value !== null);
  if (!groups.length) return false;
  return filter.join === 'any' ? groups.some(Boolean) : groups.every(Boolean);
}

function Shell({ children, user, active = 'Visão geral', breadcrumbs, onNavigate, onNotification, onOpenAi, copilotOpen, onSyncRunningChange }: { children: ReactNode; user: { name: string; demo: boolean }; active?: string; breadcrumbs?: ReactNode; onNavigate?: () => void; onNotification?: (notification: UserNotification) => void; onOpenAi?: () => void; copilotOpen?: boolean; onSyncRunningChange?: (running: boolean) => void }) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(() => localStorage.getItem('fenix-sidebar-collapsed') === 'true');
  const [helpOpen, setHelpOpen] = useState(false);
  const [fenixSync, setFenixSync] = useState<{ status: string; startedAt: string | null; lastSync?: string | null; phase?: string; total?: number; processed?: number; failed?: number; message?: string; requestQueue?: { queued: number; recentCount: number; limitPerMinute: number } }>({ status: 'idle', startedAt: null, lastSync: null });
  const [fenixSessionStatus, setFenixSessionStatus] = useState<'ok' | 'expired' | 'unknown'>('ok');
  const [clock, setClock] = useState(Date.now());
  const navigate = useNavigate();
  useEffect(() => {
    const refreshStatus = () => {
      void api<typeof fenixSync>('/api/sync/status').then(setFenixSync).catch(() => undefined);
      if (!user.demo) {
        void api<{ status: 'ok' | 'expired' | 'unknown' }>('/api/fenix-session/status')
          .then((res) => setFenixSessionStatus(res.status))
          .catch(() => undefined);
      }
    };
    refreshStatus();
    const timer = window.setInterval(refreshStatus, 3000);
    return () => window.clearInterval(timer);
  }, [user.demo]);
  useEffect(() => { onSyncRunningChange?.(fenixSync.status === 'running'); }, [fenixSync.status, onSyncRunningChange]);
  useEffect(() => {
    if (fenixSync.status !== 'running') return;
    const timer = window.setInterval(() => setClock(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [fenixSync.status]);
  const elapsedSeconds = fenixSync.startedAt ? Math.max(0, Math.floor((clock - Date.parse(fenixSync.startedAt)) / 1000)) : 0;
  const elapsed = `${String(Math.floor(elapsedSeconds / 60)).padStart(2, '0')}:${String(elapsedSeconds % 60).padStart(2, '0')}`;
  const connectionLabel = user.demo ? 'Demonstração' : fenixSync.status === 'running' ? `Atualizando · ${elapsed}` : fenixSync.status === 'partial' || fenixSync.status === 'interrupted' ? 'Atualização incompleta' : fenixSync.status === 'error' ? 'Falha na atualização' : 'Conectado ao Fênix';
  const lastSyncDate = fenixSync.lastSync && Number.isFinite(Date.parse(fenixSync.lastSync)) ? new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', timeZone: 'America/Bahia' }).format(new Date(fenixSync.lastSync)) : null;
  const lastSyncTitle = fenixSync.lastSync && Number.isFinite(Date.parse(fenixSync.lastSync)) ? new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short', timeZone: 'America/Bahia' }).format(new Date(fenixSync.lastSync)) : null;
  function navigateFromSidebar(path: string) { setMenuOpen(false); onNavigate?.(); navigate(path); }
  async function logout() { await api('/api/auth/logout', { method: 'POST' }).catch(() => undefined); navigate('/'); }
  return <div className={`app-shell ${sidebarCollapsed ? 'sidebar-collapsed' : ''} ${copilotOpen ? 'copilot-open ai-sidebar-open' : ''}`}><aside className={`sidebar ${menuOpen ? 'sidebar-open' : ''}`}>
    <Link to="/" className="brand brand-light sidebar-brand">{logo}<span>Fênix <b>Painel</b></span></Link>
    <div className="sidebar-section-label">ACOMPANHAMENTO</div><nav className="side-nav">{navItems.map((item) => <button key={item.label} type="button" title={item.label} onClick={() => navigateFromSidebar(item.path!)} className={`side-link ${active === item.label ? 'active' : ''}`}><item.icon size={17} /><span>{item.label}</span></button>)}</nav>
    <div className="sidebar-spacer" /><button className="sidebar-help" type="button" onClick={() => setHelpOpen(true)}><span className="help-icon"><HelpCircle size={17} /></span><span><b>Precisa de ajuda?</b><small>Veja como acompanhar</small></span><ArrowRight size={15} /></button>
    <Link to="/configuracoes" className={`side-link side-bottom ${active === 'Configurações' ? 'active' : ''}`}><Settings size={17} /><span>Configurações</span></Link><button className="side-link side-bottom" onClick={logout}><LogOut size={17} /><span>Sair</span></button>
    <Link to="/configuracoes?secao=perfil" className="sidebar-user" aria-label="Abrir perfil e contas vinculadas" onClick={() => { setMenuOpen(false); onNavigate?.(); }}><span className="avatar avatar-small">{user.name.slice(0, 1).toUpperCase()}</span><span className="sidebar-user-label"><b>{user.demo ? 'Demonstração' : user.name.split(' ')[0]}</b><small>{user.demo ? 'Dados fictícios' : 'Perfil e contas Fênix'}</small></span></Link>
  </aside>
  {menuOpen && <button className="mobile-scrim" aria-label="Fechar menu" onClick={() => setMenuOpen(false)} />}
  <main className="main-area"><header className="topbar"><button className="sidebar-toggle" type="button" onClick={() => setSidebarCollapsed((collapsed) => { const next = !collapsed; localStorage.setItem('fenix-sidebar-collapsed', String(next)); return next; })} aria-label={sidebarCollapsed ? 'Expandir menu lateral' : 'Recolher menu lateral'} title={sidebarCollapsed ? 'Expandir menu lateral' : 'Recolher menu lateral'}>{sidebarCollapsed ? <PanelLeftOpen size={18} /> : <PanelLeftClose size={18} />}</button><button className="mobile-menu" onClick={() => setMenuOpen(true)} aria-label="Abrir menu"><Menu size={20} /></button><div className="breadcrumb"><span>Fênix Painel</span><span>/</span>{breadcrumbs ?? <b>{active}</b>}</div><div className="top-actions">{!user.demo && fenixSessionStatus === 'expired' ? <Link to="/configuracoes?secao=perfil#settings-fenix-primary" className="connection-chip session-expired-chip" title="A sessão do Fênix expirou. Clique para reconectar sua conta em Configurações."><span className="connection-dot session-expired-dot" /> Sessão do Fênix expirada <ArrowRight size={12} style={{ marginLeft: 3 }} /></Link> : <span className={`connection-chip ${user.demo ? 'demo-chip' : ''} ${fenixSync.status === 'running' ? 'syncing-chip' : ''}`} title={user.demo ? 'Ambiente de demonstração' : lastSyncTitle ? `Última atualização: ${lastSyncTitle}${fenixSync.message ? ` · ${fenixSync.message}` : ''}` : fenixSync.message || 'Ainda não houve atualização'}><span className="connection-dot" /> {connectionLabel}{!user.demo && <small className="connection-last-update">{lastSyncDate ? `Última: ${lastSyncDate}` : 'Sem atualização'}</small>}{fenixSync.status === 'running' && fenixSync.total ? <small>{fenixSync.processed}/{fenixSync.total}{fenixSync.requestQueue?.queued ? ` · fila ${fenixSync.requestQueue.queued}` : ''}</small> : null}</span>}{onOpenAi && <button className={`button button-ai-min global-ai-button ${copilotOpen ? 'active' : ''}`} onClick={onOpenAi} aria-label={copilotOpen ? 'Recolher Copiloto IA' : 'Abrir Copiloto IA'} title={copilotOpen ? 'Recolher Copiloto IA' : 'Abrir Copiloto IA'}><Sparkles size={15} /><span>Copiloto IA</span>{copilotOpen ? <PanelRightClose size={13} style={{ marginLeft: 3 }} /> : null}</button>}<NotificationCenter onActivate={onNotification} demo={user.demo} /></div></header>
    {user.demo && <div className="demo-banner"><Eye size={14} /><span>Você está vendo dados fictícios de demonstração. Nenhuma informação real do Fênix está sendo exibida.</span><Link to="/entrar">Entrar com Fênix <ArrowRight size={13} /></Link></div>}
    {children}</main>
    {helpOpen && <div className="help-backdrop" onMouseDown={(event) => event.target === event.currentTarget && setHelpOpen(false)}><section className="help-dialog" role="dialog" aria-modal="true" aria-labelledby="help-title"><header><div><span className="help-icon"><HelpCircle size={20} /></span><div><h2 id="help-title">Como acompanhar processos</h2><p>Um guia rápido para usar o Fênix Painel.</p></div></div><button className="icon-button" onClick={() => setHelpOpen(false)} aria-label="Fechar ajuda"><X size={18} /></button></header><div className="help-content"><section><b>1. Comece pela edificação</b><p>Abra uma edificação para ver seus protocolos, etapa atual, histórico e documentos consultados no Fênix.</p></section><section><b>2. Entenda os indicadores</b><p>Os cartões mostram processos. Clique em um para abrir a lista correspondente; cada linha leva à ficha da edificação.</p></section><section><b>3. Atualize e confira mudanças</b><p>A frequência é definida em Configurações; use 0 para desativar consultas automáticas. Mudanças encontradas aparecem na campainha.</p></section><section><b>4. Use a IA como apoio</b><p>Na ficha, pergunte sobre o status, as movimentações ou os documentos. Confirme decisões e exigências no Fênix.</p></section></div><footer><button className="button button-outline" onClick={() => { setHelpOpen(false); navigateFromSidebar('/painel?view=sync'); }}>Ver consultas e sincronizações <ArrowRight size={15} /></button></footer></section></div>}
  </div>;
}

function NotificationCenter({ onActivate, demo }: { onActivate?: (notification: UserNotification) => void; demo: boolean }) {
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<UserNotification[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [permission, setPermission] = useState<NotificationPermission | 'unsupported'>(() => 'Notification' in window ? Notification.permission : 'unsupported');
  const [pushState, setPushState] = useState<'checking' | 'unconfigured' | 'ready' | 'subscribed' | 'unsupported' | 'error'>(demo ? 'unconfigured' : 'checking');
  const [pushBusy, setPushBusy] = useState(false);
  const [pushError, setPushError] = useState('');
  const notificationRef = useRef<HTMLDivElement>(null);
  const knownIds = useRef<Set<number> | null>(null);
  const desktopNoticeIds = useRef<Set<number>>(new Set());
  async function loadNotifications() {
    try {
      const response = await api<{ notifications: UserNotification[]; unreadCount: number }>('/api/notifications');
      const newItems = knownIds.current ? response.notifications.filter((item) => !knownIds.current!.has(item.id)) : [];
      if (knownIds.current && permission === 'granted' && document.visibilityState === 'visible') for (const item of newItems) {
        if (desktopNoticeIds.current.has(item.id)) continue;
        desktopNoticeIds.current.add(item.id);
        try {
          const notice = new Notification(item.title, { body: item.message, tag: `fenix-${item.id}` });
          notice.onclick = () => window.focus();
        } catch { /* the saved in-app notification remains available */ }
      }
      knownIds.current = new Set(response.notifications.map((item) => item.id));
      setItems(response.notifications); setUnreadCount(response.unreadCount);
      return response.notifications;
    } catch { /* notification polling must not interrupt dashboard use */ return []; }
  }
  useEffect(() => { void loadNotifications(); const timer = window.setInterval(() => { if (document.visibilityState === 'visible') void loadNotifications(); }, 45_000); return () => window.clearInterval(timer); }, [permission]);
  useEffect(() => {
    let cancelled = false;
    async function inspectPushSupport() {
      if (demo) { setPushState('unconfigured'); return; }
      if (!('Notification' in window) || !('serviceWorker' in navigator) || !('PushManager' in window)) { setPushState('unsupported'); return; }
      try {
        const config = await api<{ enabled: boolean; publicKey: string | null }>('/api/push/config');
        if (!config.enabled || !config.publicKey) { if (!cancelled) setPushState('unconfigured'); return; }
        if (permission === 'granted') {
          const registration = await navigator.serviceWorker.register('/service-worker.js');
          const subscription = await registration.pushManager.getSubscription();
          if (subscription) {
            await api('/api/push/subscriptions', { method: 'POST', body: JSON.stringify(subscription.toJSON()) });
            if (!cancelled) setPushState('subscribed');
            return;
          }
        }
        if (!cancelled) setPushState('ready');
      } catch {
        if (!cancelled) { setPushError('Não foi possível consultar a configuração das notificações.'); setPushState('error'); }
      }
    }
    void inspectPushSupport();
    return () => { cancelled = true; };
  }, [demo, permission]);
  useEffect(() => {
    if (!('serviceWorker' in navigator)) return;
    const onServiceWorkerMessage = (event: MessageEvent) => {
      if (event.data?.type === 'fenix:push-received') { void loadNotifications(); return; }
      if (event.data?.type === 'fenix:push-click' && Number(event.data.notificationId)) {
        void activateNotification(Number(event.data.notificationId));
      }
    };
    navigator.serviceWorker.addEventListener('message', onServiceWorkerMessage);
    return () => navigator.serviceWorker.removeEventListener('message', onServiceWorkerMessage);
  }, [onActivate]);
  useEffect(() => {
    if (!open) return;
    const closeOnOutsidePointer = (event: PointerEvent) => {
      if (event.target instanceof Node && !notificationRef.current?.contains(event.target)) setOpen(false);
    };
    const closeOnEscape = (event: KeyboardEvent) => { if (event.key === 'Escape') setOpen(false); };
    document.addEventListener('pointerdown', closeOnOutsidePointer);
    document.addEventListener('keydown', closeOnEscape);
    return () => {
      document.removeEventListener('pointerdown', closeOnOutsidePointer);
      document.removeEventListener('keydown', closeOnEscape);
    };
  }, [open]);
  async function markAllRead() { await api('/api/notifications/read-all', { method: 'POST' }); await loadNotifications(); }
  async function activateNotification(id: number) {
    const current = await loadNotifications();
    const item = current.find((notification) => notification.id === id);
    if (item) await select(item);
  }
  async function select(item: UserNotification) {
    if (!item.readAt) await api(`/api/notifications/${item.id}/read`, { method: 'POST' });
    setOpen(false); await loadNotifications(); onActivate?.(item);
  }
  async function enablePush() {
    setPushBusy(true); setPushError('');
    try {
      const nextPermission = await Notification.requestPermission();
      setPermission(nextPermission);
      if (nextPermission !== 'granted') return;
      const config = await api<{ enabled: boolean; publicKey: string | null }>('/api/push/config');
      if (!config.enabled || !config.publicKey) { setPushState('unconfigured'); return; }
      const registration = await navigator.serviceWorker.register('/service-worker.js');
      let subscription = await registration.pushManager.getSubscription();
      if (!subscription) {
        const padding = '='.repeat((4 - config.publicKey.length % 4) % 4);
        const decodedKey = window.atob((config.publicKey + padding).replace(/-/g, '+').replace(/_/g, '/'));
        const applicationServerKey = Uint8Array.from(decodedKey, (character) => character.charCodeAt(0));
        subscription = await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey });
      }
      await api('/api/push/subscriptions', { method: 'POST', body: JSON.stringify(subscription.toJSON()) });
      setPushState('subscribed');
    } catch (error) {
      setPushError(error instanceof Error ? error.message : 'Não foi possível ativar os avisos neste navegador.');
      setPushState('error');
    } finally { setPushBusy(false); }
  }
  async function disablePush() {
    setPushBusy(true); setPushError('');
    try {
      const registration = await navigator.serviceWorker.getRegistration('/');
      const subscription = await registration?.pushManager.getSubscription();
      if (subscription) {
        await api('/api/push/subscriptions', { method: 'DELETE', body: JSON.stringify({ endpoint: subscription.endpoint }) });
        await subscription.unsubscribe();
      }
      setPushState('ready');
    } catch (error) {
      setPushError(error instanceof Error ? error.message : 'Não foi possível desativar os avisos neste navegador.');
    } finally { setPushBusy(false); }
  }
  useEffect(() => {
    const url = new URL(window.location.href);
    const notificationId = Number(url.searchParams.get('pushNotification'));
    if (!notificationId) return;
    url.searchParams.delete('pushNotification');
    window.history.replaceState(window.history.state, '', `${url.pathname}${url.search}${url.hash}`);
    void activateNotification(notificationId);
  }, []);
  return <div className="notification-wrap" ref={notificationRef}><button className="icon-button notification-button" title="Notificações" aria-label={`Notificações${unreadCount ? `, ${unreadCount} não lidas` : ''}`} aria-expanded={open} onClick={() => { setOpen((value) => !value); void loadNotifications(); }}><Bell size={18} />{unreadCount > 0 && <i />}</button>{open && <section className="notification-popover" aria-label="Notificações"><header><div><b>Notificações</b><small>{unreadCount ? `${unreadCount} não lidas` : 'Tudo em dia'}</small></div>{unreadCount > 0 && <button onClick={() => void markAllRead()}><CheckCheck size={14} /> Marcar como lidas</button>}</header>
    {pushState === 'checking' && <div className="notification-permission">Verificando os avisos em segundo plano…</div>}
    {pushState === 'unconfigured' && <div className="notification-permission">{demo ? 'Avisos em segundo plano não estão disponíveis na demonstração.' : 'Avisos em segundo plano ainda não estão configurados neste servidor.'}</div>}
    {pushState === 'unsupported' && <div className="notification-permission">Este navegador não oferece notificações em segundo plano. As mudanças continuam disponíveis nesta campainha.</div>}
    {pushState === 'ready' && permission === 'denied' && <div className="notification-permission">As notificações foram bloqueadas no navegador. Altere a permissão do site nas configurações do navegador para ativá-las.</div>}
    {pushState === 'ready' && permission !== 'denied' && <div className="notification-permission"><span>Receba avisos de novas mudanças mesmo sem o painel aberto neste navegador.</span><button disabled={pushBusy} onClick={() => void enablePush()}>{pushBusy ? 'Ativando…' : 'Ativar avisos'}</button></div>}
    {pushState === 'subscribed' && <div className="notification-permission"><span>Avisos em segundo plano ativos neste navegador.</span><button disabled={pushBusy} onClick={() => void disablePush()}>{pushBusy ? 'Salvando…' : 'Desativar'}</button></div>}
    {pushState === 'error' && <div className="notification-permission notification-permission-error"><span>{pushError || 'Não foi possível consultar as notificações em segundo plano.'}</span><button disabled={pushBusy} onClick={() => void enablePush()}>{pushBusy ? 'Aguarde…' : 'Tentar novamente'}</button></div>}
    <div className="notification-list">{items.length ? items.map((item) => <button key={item.id} className={`notification-item ${item.readAt ? '' : 'unread'}`} onClick={() => void select(item)}><span className="notification-item-icon"><Bell size={15} /></span><span><b>{item.title}</b>{item.sourceAccountName && <AccountSourceBadge name={item.sourceAccountName} paused={item.sourceAccountPaused} />}<small>{item.message}</small><time>{formatDate(item.createdAt)}</time></span></button>) : <p className="notification-empty">Nenhuma alteração encontrada nas últimas sincronizações.</p>}</div></section>}</div>;
}

function useDashboard() {
  const [data, setData] = useState<Dashboard | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const refresh = async () => {
    try { const result = await api<Dashboard>('/api/dashboard'); setData(result); setError(''); }
    catch (e) { setError(e instanceof Error ? e.message : 'Não foi possível abrir o painel.'); }
    finally { setLoading(false); }
  };
  useEffect(() => { void refresh(); }, []);
  useEffect(() => {
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') void api<Dashboard>('/api/dashboard').then(setData).catch(() => undefined);
    }, 60_000);
    return () => window.clearInterval(timer);
  }, []);
  useEffect(() => {
    if (data?.historyRefresh.status !== 'running') return;
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') void api<Dashboard>('/api/dashboard').then(setData).catch(() => undefined);
    }, 3_000);
    return () => window.clearInterval(timer);
  }, [data?.historyRefresh.status]);
  return { data, error, loading, refresh };
}

function StatusPill({ status }: { status: string }) {
  const tone = statusTone(status);
  return <span className={`status-pill ${tone}`}><i />{status}</span>;
}

function AccountSourceBadge({ name, paused }: { name?: string | null; paused?: boolean }) {
  if (!name) return null;
  return <small className={`account-source-badge ${paused ? 'paused' : ''}`} title={`${name}${paused ? ' · acompanhamento pausado' : ''}`}><Cloud size={11} />{name}{paused ? ' · pausada' : ''}</small>;
}

function MetricCard({ label, value, trend, trendTone, trendPlain, icon: Icon, tone, onClick }: { label: string; value: number | string; trend?: string; trendTone?: string; trendPlain?: boolean; icon: typeof Building2; tone: string; onClick?: () => void }) {
  const content = <><span className={`metric-icon ${tone}`}><Icon size={19} /></span><span className="metric-copy"><small>{label}</small><b>{value}</b>{trend && <span className={`metric-trend ${trendTone || ''} ${trendPlain ? 'metric-trend-plain' : ''}`}>{!trendPlain && <Activity size={12} />} {trend}</span>}</span>{onClick && <span className="metric-go"><ArrowRight size={15} /></span>}</>;
  return onClick ? <button className="metric-card" onClick={onClick}>{content}</button> : <div className="metric-card metric-card-static">{content}</div>;
}

function dateKeyInBahia(value: string | null | undefined) {
  if (!value || !Number.isFinite(Date.parse(value))) return '';
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Bahia', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date(value));
  const datePart = (type: string) => parts.find((part) => part.type === type)?.value || '';
  return `${datePart('year')}-${datePart('month')}-${datePart('day')}`;
}

type BuildingSearchField = 'all' | 'reference' | 'municipality' | 'area' | 'protocol' | 'type' | 'status' | 'stage' | 'account';
type BuildingSearchFilter = { id: string; field: BuildingSearchField; value: string; label: string; accountId?: string };

const buildingSearchFields: Array<{ key: BuildingSearchField; label: string }> = [
  { key: 'reference', label: 'Edificação / referência' }, { key: 'municipality', label: 'Município' },
  { key: 'area', label: 'Área' }, { key: 'protocol', label: 'Processo / protocolo' },
  { key: 'type', label: 'Tipo de processo' }, { key: 'status', label: 'Situação' },
  { key: 'stage', label: 'Etapa atual' }, { key: 'account', label: 'Conta Fênix' },
];

function normalizedFilterText(value: string) {
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('pt-BR').trim();
}

function buildingFilterLabel(field: BuildingSearchField) {
  return field === 'all' ? 'Todos os campos' : buildingSearchFields.find((option) => option.key === field)?.label || 'Campo';
}

function matchesBuildingSearchFilter(item: Building, filter: BuildingSearchFilter) {
  if (filter.field === 'account' && filter.accountId) {
    return filter.accountId === 'primary' ? !item.sourceConnectionId : item.sourceConnectionId === filter.accountId;
  }
  const values: Record<BuildingSearchField, string> = {
    all: `${item.reference} ${item.municipality} ${item.address} ${item.area ?? ''} ${formatArea(item.area)} ${item.floors ?? ''} ${item.protocol} ${item.processType} ${item.status} ${item.stage} ${item.sourceAccountName || 'Conta principal'}`,
    reference: item.reference,
    municipality: item.municipality,
    area: `${item.area ?? ''} ${formatArea(item.area)}`,
    protocol: item.protocol,
    type: item.processType,
    status: item.status,
    stage: item.stage,
    account: item.sourceAccountName || 'Conta principal',
  };
  return normalizedFilterText(values[filter.field]).includes(normalizedFilterText(filter.value));
}

function dateFromKey(value: string) {
  const [year, month, day] = value.split('-').map(Number);
  return new Date(Date.UTC(year, month - 1, day));
}

function dateKeyFromDate(value: Date) {
  return `${value.getUTCFullYear()}-${String(value.getUTCMonth() + 1).padStart(2, '0')}-${String(value.getUTCDate()).padStart(2, '0')}`;
}

function shiftDateKey(value: string, days: number) {
  const date = dateFromKey(value);
  date.setUTCDate(date.getUTCDate() + days);
  return dateKeyFromDate(date);
}

function formatPickerDate(value: string, includeYear = true) {
  if (!value) return '';
  return new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: 'short', ...(includeYear ? { year: 'numeric' } : {}), timeZone: 'UTC' }).format(dateFromKey(value)).replace(/\.$/, '');
}

function useAnchoredPopover<T extends HTMLElement>(open: boolean, close: () => void, width: number, alignment: 'start' | 'end' = 'start', placement: 'auto' | 'below' = 'auto') {
  const anchorRef = useRef<T>(null);
  const popoverRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef(close);
  const [position, setPosition] = useState<{ top: number; left: number; width: number; maxHeight: number } | null>(null);
  closeRef.current = close;
  useEffect(() => {
    if (!open) { setPosition(null); return; }
    const updatePosition = () => {
      const anchor = anchorRef.current;
      if (!anchor) return;
      const rect = anchor.getBoundingClientRect();
      const panelWidth = Math.min(width, Math.max(0, window.innerWidth - 24));
      const panelHeight = popoverRef.current?.getBoundingClientRect().height || Math.min(500, window.innerHeight - 24);
      const left = Math.max(12, Math.min(alignment === 'end' ? rect.right - panelWidth : rect.left, window.innerWidth - panelWidth - 12));
      let top = rect.bottom + 8;
      const maxHeight = placement === 'below' ? Math.max(80, window.innerHeight - top - 12) : Math.max(80, window.innerHeight - 24);
      if (placement === 'auto' && top + panelHeight > window.innerHeight - 12 && rect.top - panelHeight - 8 >= 12) top = rect.top - panelHeight - 8;
      else if (placement === 'auto') top = Math.min(top, Math.max(12, window.innerHeight - Math.min(panelHeight, maxHeight) - 12));
      setPosition((current) => current && current.top === top && current.left === left && current.width === panelWidth && current.maxHeight === maxHeight
        ? current : { top, left, width: panelWidth, maxHeight });
    };
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node;
      if (!anchorRef.current?.contains(target) && !popoverRef.current?.contains(target)) closeRef.current();
    };
    const onKeyDown = (event: KeyboardEvent) => { if (event.key === 'Escape') closeRef.current(); };
    updatePosition();
    const frame = window.requestAnimationFrame(updatePosition);
    document.addEventListener('pointerdown', onPointerDown, true);
    document.addEventListener('keydown', onKeyDown);
    window.addEventListener('resize', updatePosition);
    window.addEventListener('scroll', updatePosition, true);
    const resizeObserver = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(updatePosition);
    if (anchorRef.current) resizeObserver?.observe(anchorRef.current);
    if (popoverRef.current) resizeObserver?.observe(popoverRef.current);
    return () => {
      window.cancelAnimationFrame(frame);
      document.removeEventListener('pointerdown', onPointerDown, true);
      document.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('resize', updatePosition);
      window.removeEventListener('scroll', updatePosition, true);
      resizeObserver?.disconnect();
    };
  }, [open, width, alignment, placement]);
  return { anchorRef, popoverRef, position };
}

function BuildingFilterSearch({ filters, sourceAccounts, inputRef, query, onQueryChange, onAdd, onRemove }: {
  filters: BuildingSearchFilter[]; sourceAccounts: Array<{ id: string; label: string }>;
  inputRef: RefObject<HTMLInputElement | null>; query: string; onQueryChange: (query: string) => void;
  onAdd: (filter: BuildingSearchFilter) => void; onRemove: (id: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const { anchorRef, popoverRef, position } = useAnchoredPopover<HTMLDivElement>(open, () => setOpen(false), 470, 'start', 'below');
  const value = query.trim();
  const availableAccounts = [{ id: 'primary', label: 'Conta principal' }, ...sourceAccounts];
  const addFilter = (field: BuildingSearchField, account?: { id: string; label: string }) => {
    const filterValue = account?.label || value;
    if (!filterValue) return;
    onAdd({ id: crypto.randomUUID(), field, value: filterValue, label: `${buildingFilterLabel(field)}: ${filterValue}`, ...(account ? { accountId: account.id } : {}) });
    onQueryChange('');
    setOpen(false);
    inputRef.current?.focus();
  };
  const suggestions = value ? [
    { field: 'all' as const, label: 'Todos os campos', detail: `Buscar “${value}” em todos os campos` },
    ...buildingSearchFields.map(({ key, label }) => ({ field: key, label, detail: `Buscar “${value}” em ${label.toLocaleLowerCase('pt-BR')}` })),
  ] : [];
  return <>
    <div className="search-box building-filter-search" ref={anchorRef}>
      <Search size={15} aria-hidden="true" />
      <div className="building-filter-chips" aria-label="Filtros ativos">
        {filters.map((filter) => <span className="building-filter-chip" key={filter.id} title={filter.label}><span>{filter.label}</span><button type="button" aria-label={`Remover filtro ${filter.label}`} onClick={() => onRemove(filter.id)}><X size={12} /></button></span>)}
      </div>
      <input ref={inputRef} value={query} onFocus={() => setOpen(true)} onChange={(event) => { onQueryChange(event.target.value); setOpen(true); }} onKeyDown={(event) => { if (event.key === 'Enter' && suggestions.length) { event.preventDefault(); addFilter(suggestions[0].field); } }} placeholder={filters.length ? 'Adicionar filtro…' : 'Buscar por edificação, município, processo…'} aria-label="Pesquisar ou adicionar um filtro" aria-expanded={open} aria-controls="building-filter-suggestions" />
      <kbd>⌘ K</kbd>
    </div>
    {open && createPortal(<div id="building-filter-suggestions" className="building-filter-suggestions" ref={popoverRef} role="listbox" style={{ position: 'fixed', top: position?.top ?? 0, left: position?.left ?? 0, width: position?.width ?? 470, maxHeight: position?.maxHeight, visibility: position ? 'visible' : 'hidden' }}>
      {value ? <>
        <div className="filter-suggestion-heading">BUSCAR {value.toLocaleUpperCase('pt-BR')}</div>
        {suggestions.map((suggestion, index) => <button type="button" role="option" aria-selected="false" className={`filter-suggestion-option ${index === 0 ? 'primary' : ''}`} key={suggestion.field} onMouseDown={(event) => event.preventDefault()} onClick={() => addFilter(suggestion.field)}><span className="filter-suggestion-icon"><Search size={14} /></span><span><b>{suggestion.label}</b><small>{suggestion.detail}</small></span></button>)}
        {availableAccounts.filter((account) => normalizedFilterText(account.label).includes(normalizedFilterText(value))).map((account) => <button type="button" role="option" aria-selected="false" className="filter-suggestion-option" key={account.id} onMouseDown={(event) => event.preventDefault()} onClick={() => addFilter('account', account)}><span className="filter-suggestion-icon"><Cloud size={14} /></span><span><b>Conta Fênix: {account.label}</b><small>Filtrar apenas esta conta</small></span></button>)}
      </> : <>
        <div className="filter-suggestion-heading">PESQUISA E FILTROS</div>
        <p className="filter-suggestion-hint">Digite um valor para escolher em qual campo pesquisar.</p>
        <div className="filter-suggestion-heading filter-suggestion-subheading">CONTAS FÊNIX</div>{availableAccounts.map((account) => <button type="button" role="option" aria-selected="false" className="filter-suggestion-option" key={account.id} onMouseDown={(event) => event.preventDefault()} onClick={() => addFilter('account', account)}><span className="filter-suggestion-icon"><Cloud size={14} /></span><span><b>{account.label}</b><small>Mostrar edificações desta conta</small></span></button>)}
      </>}
    </div>, document.body)}
  </>;
}

function DateRangePicker({ from, to, onApply, label = 'Período' }: { from: string; to: string; onApply: (from: string, to: string) => void; label?: string }) {
  const [open, setOpen] = useState(false);
  const today = dateKeyInBahia(new Date().toISOString());
  const [draftFrom, setDraftFrom] = useState(from);
  const [draftTo, setDraftTo] = useState(to);
  const [visibleMonth, setVisibleMonth] = useState(`${(from || today).slice(0, 7)}-01`);
  const { anchorRef, popoverRef, position } = useAnchoredPopover<HTMLButtonElement>(open, () => setOpen(false), 650, 'end');
  useEffect(() => {
    if (!open) return;
    setDraftFrom(from); setDraftTo(to); setVisibleMonth(`${(from || today).slice(0, 7)}-01`);
  }, [open, from, to, today]);
  const choosePreset = (preset: string) => {
    if (preset === 'all') { setDraftFrom(''); setDraftTo(''); return; }
    let nextFrom = today; let nextTo = today;
    if (preset === 'yesterday') nextFrom = nextTo = shiftDateKey(today, -1);
    if (preset === '7days') nextFrom = shiftDateKey(today, -6);
    if (preset === '30days') nextFrom = shiftDateKey(today, -29);
    if (preset === 'thisMonth') nextFrom = `${today.slice(0, 7)}-01`;
    if (preset === 'lastMonth') {
      const current = dateFromKey(`${today.slice(0, 7)}-01`);
      const previousStart = new Date(Date.UTC(current.getUTCFullYear(), current.getUTCMonth() - 1, 1));
      nextFrom = dateKeyFromDate(previousStart);
      nextTo = shiftDateKey(`${today.slice(0, 7)}-01`, -1);
    }
    setDraftFrom(nextFrom); setDraftTo(nextTo); setVisibleMonth(`${nextFrom.slice(0, 7)}-01`);
  };
  const selectDay = (day: string) => {
    if (!draftFrom || draftTo) { setDraftFrom(day); setDraftTo(''); return; }
    if (day < draftFrom) { setDraftTo(draftFrom); setDraftFrom(day); }
    else setDraftTo(day);
  };
  const changeDraftFrom = (value: string) => {
    setDraftFrom(value);
    if (value && draftTo && draftTo < value) setDraftTo(value);
    if (value) setVisibleMonth(`${value.slice(0, 7)}-01`);
  };
  const changeDraftTo = (value: string) => {
    setDraftTo(value);
    if (value && draftFrom && value < draftFrom) setDraftFrom(value);
    if (value) setVisibleMonth(`${value.slice(0, 7)}-01`);
  };
  const monthDate = dateFromKey(visibleMonth);
  const year = monthDate.getUTCFullYear(); const monthIndex = monthDate.getUTCMonth();
  const monthLabel = new Intl.DateTimeFormat('pt-BR', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(monthDate);
  const monthHeading = `${monthLabel.charAt(0).toLocaleUpperCase('pt-BR')}${monthLabel.slice(1)}`;
  const firstWeekday = new Date(Date.UTC(year, monthIndex, 1)).getUTCDay();
  const daysInMonth = new Date(Date.UTC(year, monthIndex + 1, 0)).getUTCDate();
  const cellCount = Math.ceil((firstWeekday + daysInMonth) / 7) * 7;
  const calendarDays = Array.from({ length: cellCount }, (_, index) => {
    const day = index - firstWeekday + 1;
    return day > 0 && day <= daysInMonth ? `${year}-${String(monthIndex + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}` : '';
  });
  const title = !from && !to ? 'Todo o período' : from && to && from === to ? formatPickerDate(from) : `${formatPickerDate(from, false)} – ${formatPickerDate(to || from)}`;
  const shiftMonth = (delta: number) => {
    const next = new Date(Date.UTC(year, monthIndex + delta, 1));
    setVisibleMonth(dateKeyFromDate(next));
  };
  return <>
    <button ref={anchorRef} type="button" className="period-trigger" onClick={() => setOpen((value) => !value)} aria-haspopup="dialog" aria-expanded={open}><CalendarDays size={15} /><span><small>{label}</small><b>{title}</b></span><ChevronRight size={14} className="period-trigger-chevron" /></button>
    {open && createPortal(<div className="period-picker-popover" ref={popoverRef} role="dialog" aria-label="Selecionar período" style={{ position: 'fixed', top: position?.top ?? 0, left: position?.left ?? 0, width: position?.width ?? 650, maxHeight: position?.maxHeight, visibility: position ? 'visible' : 'hidden' }}>
      <header className="period-picker-header"><div><b>Selecionar período</b><small>Escolha uma opção rápida ou monte um intervalo.</small></div><button type="button" aria-label="Fechar seletor de período" onClick={() => setOpen(false)}><X size={16} /></button></header>
      <div className="period-picker-body">
        <nav className="period-presets" aria-label="Períodos predefinidos">{[
          ['today', 'Hoje'], ['yesterday', 'Ontem'], ['7days', 'Últimos 7 dias'], ['30days', 'Últimos 30 dias'], ['thisMonth', 'Este mês'], ['lastMonth', 'Mês passado'], ['all', 'Todo o período'],
        ].map(([key, text]) => <button type="button" key={key} className={key === 'all' && !draftFrom && !draftTo ? 'selected' : ''} onClick={() => choosePreset(key)}>{text}</button>)}</nav>
        <div className="period-calendar">
          <div className="period-calendar-heading"><button type="button" aria-label="Mês anterior" onClick={() => shiftMonth(-1)}><ChevronLeft size={17} /></button><b>{monthHeading}</b><button type="button" aria-label="Próximo mês" onClick={() => shiftMonth(1)}><ChevronRight size={17} /></button></div>
          <div className="period-range-summary"><label className="period-range-date"><small>Início</small><input type="date" aria-label="Data inicial" value={draftFrom} onChange={(event) => changeDraftFrom(event.target.value)} /></label><span className="period-range-dash">—</span><label className="period-range-date"><small>Término</small><input type="date" aria-label="Data final" min={draftFrom || undefined} value={draftTo} onChange={(event) => changeDraftTo(event.target.value)} /></label></div>
          <div className="period-calendar-grid period-weekdays">{['D', 'S', 'T', 'Q', 'Q', 'S', 'S'].map((day, index) => <span key={`${day}-${index}`}>{day}</span>)}</div>
          <div className="period-calendar-grid">{calendarDays.map((day, index) => {
            if (!day) return <span className="period-calendar-empty" key={`empty-${index}`} />;
            const selected = day === draftFrom || day === draftTo;
            const inRange = Boolean(draftFrom && draftTo && day > draftFrom && day < draftTo);
            return <button type="button" key={day} className={`${selected ? 'selected' : ''} ${inRange ? 'in-range' : ''} ${day === today ? 'today' : ''}`} aria-pressed={selected} onClick={() => selectDay(day)}>{Number(day.slice(-2))}</button>;
          })}</div>
          <small className="period-calendar-help">Selecione a data inicial e depois a final.</small>
        </div>
      </div>
      <footer className="period-picker-footer"><button type="button" className="text-link" onClick={() => { setDraftFrom(''); setDraftTo(''); }}>Limpar período</button><div><button type="button" className="button button-outline" onClick={() => setOpen(false)}>Cancelar</button><button type="button" className="button button-teal" onClick={() => { const start = draftFrom; const end = draftTo || draftFrom; onApply(start, end); setOpen(false); }}>Aplicar</button></div></footer>
    </div>, document.body)}
  </>;
}

function ProcessWorkspace({ view, processes, buildings, sourceAccounts, historyRefreshStatus, processMenuFilters, searchInputRef, onOpen, onAsk }: {
  view: string; processes: DashboardProcess[]; buildings: Building[]; sourceAccounts: Array<{ id: string; label: string }>; historyRefreshStatus: string; processMenuFilters: ProcessMenuFilters; searchInputRef: RefObject<HTMLInputElement | null>;
  onOpen: (building: Building, tab?: string, processId?: string) => void; onAsk: (building: Building, prompt?: string) => void;
}) {
  const location = useLocation();
  const [query, setQuery] = useState('');
  const [scope, setScope] = useState(new URLSearchParams(location.search).get('filter') || 'all');
  const [sourceFilter, setSourceFilter] = useState('all');
  const [appliedDateFrom, setAppliedDateFrom] = useState('');
  const [appliedDateTo, setAppliedDateTo] = useState('');
  useEffect(() => { setScope(new URLSearchParams(location.search).get('filter') || 'all'); setQuery(''); setAppliedDateFrom(''); setAppliedDateTo(''); }, [view, location.search]);
  const title = view === 'projects' ? 'Projetos (ACP)' : view === 'analysis' ? 'Em Análise' : view === 'notified' ? 'Notificados' : view === 'stopped' ? 'Parados' : view === 'certificates' ? 'AVCBs e CLCBs' : 'Processos';
  const menuFilterKey = (['projects', 'analysis', 'notified', 'stopped', 'certificates'].includes(view) ? view : null) as ProcessMenuKey | null;
  const matchingView = processes.filter((item) => {
    if (sourceFilter === 'primary' && item.sourceConnectionId) return false;
    if (sourceFilter !== 'all' && sourceFilter !== 'primary' && item.sourceConnectionId !== sourceFilter) return false;
    const category = `${item.type} ${item.status} ${item.stage}`.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
    const status = `${item.status} ${item.stage}`.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
    if (menuFilterKey && !matchesProcessMenuFilter(item, processMenuFilters[menuFilterKey] || DEFAULT_PROCESS_MENU_FILTERS[menuFilterKey])) return false;
    if (view === 'projects' && scope === 'analysis' && !/analise/.test(status)) return false;
    if (view === 'projects' && scope === 'notified' && !/notific/.test(status)) return false;
    if (view === 'projects' && scope === 'approved' && !/aprov|homolog|certific/.test(status)) return false;
    if (view === 'stopped' && scope === 'stopped:draft' && !/rascunho de protocolo/.test(status)) return false;
    if (view === 'stopped' && scope === 'stopped:documentation' && !/pendente de documentacao/.test(status)) return false;
    if (view === 'stopped' && scope === 'stopped:forwarding' && !/pendente de encaminhamento/.test(status)) return false;
    if (scope.startsWith('type:') && !category.includes(scope.slice(5).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase())) return false;
    if (scope === 'approved:avcb' && !(/avcb/.test(category) && /aprov|homolog|certific/.test(status))) return false;
    if (scope === 'approved:clcb' && !(/clcb/.test(category) && /aprov|homolog|certific/.test(status))) return false;
    if (scope === 'in-progress:certificates' && !(/avcb|clcb/.test(category) && !/aprov|homolog|certific/.test(status))) return false;
    if (scope.startsWith('process:') && item.id !== scope.slice('process:'.length)) return false;
    const dateValue = view === 'analysis' ? item.analysisEnteredAt : view === 'notified' ? item.notificationEnteredAt : item.latestActivityAt;
    const dateKey = dateKeyInBahia(dateValue);
    if ((appliedDateFrom || appliedDateTo) && (!dateKey || (appliedDateFrom && dateKey < appliedDateFrom) || (appliedDateTo && dateKey > appliedDateTo))) return false;
    if (scope === 'attention' && !/pend|exig|document|retific|notific/.test(status)) return false;
    const needle = query.trim().toLocaleLowerCase('pt-BR');
    return !needle || `${item.buildingReference} ${item.municipality} ${item.protocol} ${item.type} ${item.status} ${item.stage}`.toLocaleLowerCase('pt-BR').includes(needle);
  });
  const tabs: string[][] = [];
  const pageSize = 12;
  const [page, setPage] = useState(1);
  useEffect(() => setPage(1), [query, scope, sourceFilter, view, appliedDateFrom, appliedDateTo]);
  const pageCount = Math.max(1, Math.ceil(matchingView.length / pageSize));
  const pageRows = matchingView.slice((page - 1) * pageSize, page * pageSize);
  const buildingsById = new Map(buildings.map((building) => [building.id, building]));
  const exportRows: ExcelCell[][] = matchingView.map((item) => {
    const dateValue = view === 'analysis' ? item.analysisEnteredAt : view === 'notified' ? item.notificationEnteredAt : item.latestActivityAt;
    return [item.sourceAccountName || 'Conta principal', item.buildingReference, item.municipality, item.protocol, item.type, item.notifiedBy || '', item.status, item.stage, item.documentCount, formatDate(dateValue)];
  });
  const intro = view === 'projects' ? 'Projetos técnicos PT e PTS vinculados às edificações acompanhadas.'
    : view === 'analysis' ? 'Processos com etapa atual em análise pelo Corpo de Bombeiros.'
    : view === 'notified' ? 'Processos com notificação registrada; abra a edificação para consultar documentos e histórico.'
    : view === 'stopped' ? 'Processos sem avanço nas etapas Rascunho de Protocolo, Pendente de Documentação ou Pendente de Encaminhamento.'
    : view === 'certificates' ? 'Edificações com processo homologado ou certificado de aprovação.'
    : 'Os indicadores e esta lista usam a mesma unidade: processos do Fênix.';
  return <section className="building-section process-workspace">
    <div className="section-title-row"><div><h2>{title} <span>{matchingView.length}</span></h2><p>{intro}</p></div><ExcelExportButton filename={`fenix-${title}`} sheetName={title} columns={['Conta Fênix', 'Edificação', 'Município', 'Protocolo', 'Tipo de processo', 'Servidor Responsável', 'Status', 'Etapa atual', 'Documentos sincronizados', view === 'analysis' ? 'Entrada em análise' : view === 'notified' ? 'Data da notificação' : 'Última atualização']} rows={exportRows} /></div>
    <div className="table-toolbar process-toolbar"><div className="process-date-filters"><DateRangePicker from={appliedDateFrom} to={appliedDateTo} onApply={(from, to) => { setAppliedDateFrom(from); setAppliedDateTo(to); }} label="Atividade" />{(appliedDateFrom || appliedDateTo) && <button className="text-link" onClick={() => { setAppliedDateFrom(''); setAppliedDateTo(''); }}>Limpar datas</button>}{sourceAccounts.length > 0 && <label className="source-filter-label">Conta<select value={sourceFilter} onChange={(event) => setSourceFilter(event.target.value)}><option value="all">Todas</option><option value="primary">Conta principal</option>{sourceAccounts.map((account) => <option key={account.id} value={account.id}>{account.label}</option>)}</select></label>}</div><label className="search-box"><Search size={15} /><input ref={searchInputRef} value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Buscar edificação, município ou protocolo..." /><kbd>⌘ K</kbd></label></div>
    <div className="table-wrap"><table className="process-table"><thead><tr><th>EDIFICAÇÃO</th><th>PROCESSO / PROTOCOLO</th><th>ETAPA</th><th>DOCUMENTOS</th><th>{view === 'analysis' ? 'ENTRADA EM ANÁLISE' : view === 'notified' ? 'DATA DA NOTIFICAÇÃO' : 'ÚLTIMA ATUALIZAÇÃO'}</th><th></th></tr></thead><tbody>{pageRows.map((item) => {
      const building = buildingsById.get(item.buildingId);
      const dateValue = view === 'analysis' ? item.analysisEnteredAt : view === 'notified' ? item.notificationEnteredAt : item.latestActivityAt;
      return <tr key={item.id} className="clickable-row" onClick={() => building && onOpen(building, view === 'documents' ? 'Documentos' : undefined, item.id)}>
        <td><span className="building-cell"><span className="building-thumb"><Building2 size={17} /></span><span><b>{item.buildingReference}</b><small>{item.municipality || 'Município não informado'}</small><AccountSourceBadge name={item.sourceAccountName} paused={item.sourceAccountPaused} /></span></span></td>
        <td><b className="protocol-text">{item.protocol || 'Protocolo não informado'}</b><small className="table-subtext">{item.type}</small>{item.notifiedBy && <small className="table-subtext table-notified-by" title={`Servidor Responsável: ${item.notifiedBy}`}>Servidor Responsável: {item.notifiedBy}</small>}</td>
        <td><StatusPill status={item.stage || item.status} /><small className="table-subtext">{item.status}</small></td>
        <td><span className={item.documentCount ? 'document-count' : 'document-count document-count-muted'}>{item.documentCount ? `${item.documentCount} anexo${item.documentCount === 1 ? '' : 's'} sincronizado${item.documentCount === 1 ? '' : 's'}` : 'Consultar no Fênix ao abrir'}</span></td>
        <td><span className="sync-time">{formatDate(dateValue) === '—' && historyRefreshStatus === 'running' ? 'Atualizando histórico…' : formatDate(dateValue)}</span></td>
        <td><div className="row-actions"><button className="ai-row-button" title="Entender processo com IA" aria-label={`Entender ${item.protocol} com IA`} onClick={(event) => { event.stopPropagation(); if (building) onAsk(building, `Explique a situação atual do processo ${item.protocol}, incluindo a etapa, as pendências e o próximo passo recomendado com base nos dados disponíveis.`); }}><Sparkles size={15} /></button><button className="row-open" aria-label="Abrir processo" onClick={(event) => { event.stopPropagation(); if (building) onOpen(building, view === 'documents' ? 'Documentos' : undefined, item.id); }}><ArrowRight size={15} /></button></div></td>
      </tr>;
    })}{!pageRows.length && <tr><td colSpan={6} className="empty-row"><Search size={20} /><b>Nenhum processo encontrado</b><span>Ajuste a busca ou escolha outra categoria.</span></td></tr>}</tbody></table></div>
    <div className="table-foot"><span>{matchingView.length} processo{matchingView.length === 1 ? '' : 's'} · {view === 'documents' ? 'documentos oficiais carregam ao abrir a edificação' : 'origem: processos sincronizados do Fênix'}</span><div className="table-pagination"><button onClick={() => setPage((current) => Math.max(1, current - 1))} disabled={page <= 1}>Anterior</button><span>{page} / {pageCount}</span><button onClick={() => setPage((current) => Math.min(pageCount, current + 1))} disabled={page >= pageCount}>Próxima</button></div></div>
  </section>;
}

function RequestsWorkspace({ buildings, sourceAccounts, lastSync, onOpen, onManageBuildings }: {
  buildings: Building[]; sourceAccounts: Array<{ id: string; label: string }>; lastSync: string | null;
  onOpen: (building: Building, tab?: string, processId?: string) => void; onManageBuildings: () => void;
}) {
  const [requests, setRequests] = useState<FenixAccountRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [reloadVersion, setReloadVersion] = useState(0);
  const [query, setQuery] = useState('');
  const [serviceType, setServiceType] = useState('all');
  const [status, setStatus] = useState('all');
  const [renewal, setRenewal] = useState('all');
  const [event, setEvent] = useState('');
  const [requestNumber, setRequestNumber] = useState('');
  const [protocolNumber, setProtocolNumber] = useState('');
  const [notification, setNotification] = useState('');
  const [acp, setAcp] = useState('');
  const [avcb, setAvcb] = useState('');
  const [dae, setDae] = useState('');
  const [sourceFilter, setSourceFilter] = useState('all');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [page, setPage] = useState(1);
  const [officialSummaryTarget, setOfficialSummaryTarget] = useState<FenixAccountRequest | null>(null);
  const [officialSummary, setOfficialSummary] = useState<OfficialRequestSummaryResponse | null>(null);
  const [officialSummaryLoading, setOfficialSummaryLoading] = useState(false);
  const [officialSummaryError, setOfficialSummaryError] = useState('');
  const officialSummaryRequestVersion = useRef(0);
  const [projectDetails, setProjectDetails] = useState<RequesterProjectDetailsResponse | null>(null);
  const [projectDetailsLoading, setProjectDetailsLoading] = useState(false);
  const [projectDetailsError, setProjectDetailsError] = useState('');
  const projectDetailsRequestVersion = useRef(0);
  const [requestDetailTab, setRequestDetailTab] = useState<'summary' | 'project' | 'responsibles' | 'history'>('summary');
  const [paymentsTarget, setPaymentsTarget] = useState<FenixAccountRequest | null>(null);
  const [officialPayments, setOfficialPayments] = useState<OfficialRequestPaymentsResponse | null>(null);
  const [paymentsLoading, setPaymentsLoading] = useState(false);
  const [paymentsError, setPaymentsError] = useState('');
  const paymentsRequestVersion = useRef(0);
  const pageSize = 25;
  useEffect(() => {
    let active = true;
    setLoading(true);
    api<{ requests: FenixAccountRequest[] }>('/api/requests')
      .then((result) => { if (active) { setRequests(result.requests); setError(''); } })
      .catch((e) => { if (active) setError(e instanceof Error ? e.message : 'Não foi possível carregar as solicitações.'); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [lastSync, reloadVersion]);
  useEffect(() => setPage(1), [query, serviceType, status, renewal, event, requestNumber, protocolNumber, notification, acp, avcb, dae, sourceFilter, dateFrom, dateTo]);
  const normalize = (value: string) => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('pt-BR').trim();
  const contains = (value: string, needle: string) => !needle.trim() || normalize(value).includes(normalize(needle));
  const renewalState = (value: string) => /^(s|sim|true|1|yes)$/.test(normalize(value)) ? 'yes' : /^(n|nao|false|0|sem)$/.test(normalize(value)) ? 'no' : 'unknown';
  const filtered = requests.filter((item) => {
    const matchesSource = sourceFilter === 'all' || (sourceFilter === 'primary' ? !item.sourceConnectionId : item.sourceConnectionId === sourceFilter);
    const date = dateKeyInBahia(item.protocolDate);
    const matchesDate = (!dateFrom || (date && date >= dateFrom)) && (!dateTo || (date && date <= dateTo));
    const matchesRenewal = renewal === 'all' || renewalState(item.renewal) === renewal;
    const matchesText = contains(`${item.buildingReference} ${item.municipality} ${item.remoteId} ${item.requestNumber} ${item.protocolNumber} ${item.serviceType} ${item.status} ${item.renewal} ${item.event} ${item.notificationNumber} ${item.acpProtocol} ${item.avcbNumber} ${item.daeNumber} ${item.sourceAccountName || ''}`, query);
    return matchesSource && matchesDate && matchesRenewal && matchesText
      && (serviceType === 'all' || normalize(item.serviceType) === normalize(serviceType))
      && (status === 'all' || normalize(item.status) === normalize(status))
      && contains(item.event, event) && contains(item.requestNumber, requestNumber) && contains(item.protocolNumber, protocolNumber)
      && contains(item.notificationNumber, notification) && contains(item.acpProtocol, acp)
      && contains(item.avcbNumber, avcb) && contains(item.daeNumber, dae);
  });
  const serviceOptions = [...new Set([...['Análise', 'Reanálise', 'Vistoria', 'Revistoria', 'Análise Simplificada', 'Reanálise Simplificada'], ...requests.map((item) => item.serviceType)].filter(Boolean))];
  const statusOptions = [...new Set(requests.map((item) => item.status).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'pt-BR'));
  const pageCount = Math.max(1, Math.ceil(filtered.length / pageSize));
  const pageRows = filtered.slice((page - 1) * pageSize, page * pageSize);
  const buildingById = new Map(buildings.map((building) => [building.id, building]));
  const exportRows: ExcelCell[][] = filtered.map((item) => [item.sourceAccountName || 'Conta principal', item.buildingReference, item.municipality, item.serviceType, item.requestNumber, item.protocolNumber, item.status, item.renewal, item.event, formatDate(item.protocolDate), item.notificationNumber, item.acpProtocol, item.avcbNumber, item.daeNumber]);
  const clearFilters = () => { setQuery(''); setServiceType('all'); setStatus('all'); setRenewal('all'); setEvent(''); setRequestNumber(''); setProtocolNumber(''); setNotification(''); setAcp(''); setAvcb(''); setDae(''); setSourceFilter('all'); setDateFrom(''); setDateTo(''); };
  const loadProjectDetails = async (item: FenixAccountRequest) => {
    const requestVersion = ++projectDetailsRequestVersion.current;
    setProjectDetails(null);
    setProjectDetailsError('');
    setProjectDetailsLoading(true);
    try {
      const result = await api<RequesterProjectDetailsResponse>(`/api/requests/${encodeURIComponent(item.id)}/project-details`);
      if (requestVersion === projectDetailsRequestVersion.current) setProjectDetails(result);
    } catch (e) {
      if (requestVersion === projectDetailsRequestVersion.current) setProjectDetailsError(e instanceof Error ? e.message : 'Não foi possível consultar os dados do projeto no Fênix.');
    } finally {
      if (requestVersion === projectDetailsRequestVersion.current) setProjectDetailsLoading(false);
    }
  };
  const loadOfficialSummary = async (item: FenixAccountRequest) => {
    const requestVersion = ++officialSummaryRequestVersion.current;
    setOfficialSummaryTarget(item);
    setOfficialSummary(null);
    setOfficialSummaryError('');
    setOfficialSummaryLoading(true);
    setRequestDetailTab('summary');
    void loadProjectDetails(item);
    try {
      const result = await api<OfficialRequestSummaryResponse>(`/api/requests/${encodeURIComponent(item.id)}/official-summary`);
      if (requestVersion === officialSummaryRequestVersion.current) setOfficialSummary(result);
    } catch (e) {
      if (requestVersion === officialSummaryRequestVersion.current) setOfficialSummaryError(e instanceof Error ? e.message : 'Não foi possível consultar a lista oficial do Fênix.');
    } finally {
      if (requestVersion === officialSummaryRequestVersion.current) setOfficialSummaryLoading(false);
    }
  };
  const closeOfficialSummary = () => {
    officialSummaryRequestVersion.current += 1;
    projectDetailsRequestVersion.current += 1;
    setOfficialSummaryTarget(null);
    setOfficialSummary(null);
    setOfficialSummaryError('');
    setOfficialSummaryLoading(false);
    setProjectDetails(null);
    setProjectDetailsError('');
    setProjectDetailsLoading(false);
  };
  const loadPayments = async (item: FenixAccountRequest) => {
    const requestVersion = ++paymentsRequestVersion.current;
    setPaymentsTarget(item);
    setOfficialPayments(null);
    setPaymentsError('');
    setPaymentsLoading(true);
    try {
      const result = await api<OfficialRequestPaymentsResponse>(`/api/requests/${encodeURIComponent(item.id)}/payments`);
      if (requestVersion === paymentsRequestVersion.current) setOfficialPayments(result);
    } catch (e) {
      if (requestVersion === paymentsRequestVersion.current) setPaymentsError(e instanceof Error ? e.message : 'Não foi possível consultar os pagamentos desta solicitação.');
    } finally {
      if (requestVersion === paymentsRequestVersion.current) setPaymentsLoading(false);
    }
  };
  const closePayments = () => {
    paymentsRequestVersion.current += 1;
    setPaymentsTarget(null);
    setOfficialPayments(null);
    setPaymentsError('');
    setPaymentsLoading(false);
  };
  useEffect(() => {
    if (!officialSummaryTarget) return;
    const closeOnEscape = (event: KeyboardEvent) => { if (event.key === 'Escape') closeOfficialSummary(); };
    window.addEventListener('keydown', closeOnEscape);
    return () => window.removeEventListener('keydown', closeOnEscape);
  }, [officialSummaryTarget]);
  useEffect(() => {
    if (!paymentsTarget) return;
    const closeOnEscape = (event: KeyboardEvent) => { if (event.key === 'Escape') closePayments(); };
    window.addEventListener('keydown', closeOnEscape);
    return () => window.removeEventListener('keydown', closeOnEscape);
  }, [paymentsTarget]);
  const hasFilters = Boolean(query || serviceType !== 'all' || status !== 'all' || renewal !== 'all' || event || requestNumber || protocolNumber || notification || acp || avcb || dae || sourceFilter !== 'all' || dateFrom || dateTo);
  return <section className="building-section request-workspace">
    <div className="section-title-row"><div><h2>Minhas solicitações <span>{filtered.length}</span></h2><p>Lista da conta sincronizada com o Fênix, incluindo solicitações sem edificação selecionada para acompanhamento.</p></div><ExcelExportButton filename="fenix-solicitacoes" sheetName="Solicitações" columns={['Conta Fênix', 'Edificação', 'Município', 'Serviço', 'Nº da Solicitação', 'Nº do Protocolo', 'Status', 'Renovação', 'Evento', 'Data do protocolo', 'Notificação', 'ACP', 'AVCB', 'DAE']} rows={exportRows} /></div>
    <div className="request-filter-grid">
      <label>Tipo de serviço<select value={serviceType} onChange={(e) => setServiceType(e.target.value)}><option value="all">Todos</option>{serviceOptions.map((item) => <option key={item} value={item}>{item}</option>)}</select></label>
      <label>Status<select value={status} onChange={(e) => setStatus(e.target.value)}><option value="all">Todos</option>{statusOptions.map((item) => <option key={item} value={item}>{item}</option>)}</select></label>
      <label>Renovação<select value={renewal} onChange={(e) => setRenewal(e.target.value)}><option value="all">Todas</option><option value="yes">Sim</option><option value="no">Não</option></select></label>
      <label>Evento<input value={event} onChange={(e) => setEvent(e.target.value)} placeholder="Filtrar evento" /></label>
      <label>Nº da Solicitação<input value={requestNumber} onChange={(e) => setRequestNumber(e.target.value)} placeholder="Número da solicitação" /></label>
      <label>Nº do Protocolo<input value={protocolNumber} onChange={(e) => setProtocolNumber(e.target.value)} placeholder="Número do protocolo" /></label>
      <label>Número da notificação<input value={notification} onChange={(e) => setNotification(e.target.value)} placeholder="Notificação" /></label>
      <label>Protocolo ACP<input value={acp} onChange={(e) => setAcp(e.target.value)} placeholder="ACP" /></label>
      <label>Número do AVCB<input value={avcb} onChange={(e) => setAvcb(e.target.value)} placeholder="AVCB" /></label>
      <label>Número do DAE<input value={dae} onChange={(e) => setDae(e.target.value)} placeholder="DAE" /></label>
      {sourceAccounts.length > 0 && <label>Conta Fênix<select value={sourceFilter} onChange={(e) => setSourceFilter(e.target.value)}><option value="all">Todas</option><option value="primary">Conta principal</option>{sourceAccounts.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}</select></label>}
      <div className="request-date-filter"><DateRangePicker from={dateFrom} to={dateTo} onApply={(from, to) => { setDateFrom(from); setDateTo(to); }} label="Data do protocolo" /></div>
      <label className="request-search-field">Buscar<input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Edificação, município, solicitação ou protocolo" /></label>
    </div>
    {hasFilters && <button className="text-link request-clear-filters" type="button" onClick={clearFilters}>Limpar filtros</button>}
    {error && <div className="settings-message error" role="alert">{error}<button className="text-link" type="button" onClick={() => setReloadVersion((value) => value + 1)} disabled={loading}>{loading ? 'Consultando…' : 'Tentar novamente'}</button></div>}
    <div className="table-wrap"><table className="request-table"><thead><tr><th>EDIFICAÇÃO</th><th>TIPO DE SERVIÇO</th><th>SOLICITAÇÃO / PROTOCOLO</th><th>STATUS</th><th>DATA</th><th>NOTIFICAÇÃO</th><th>DAE</th><th></th></tr></thead><tbody>
      {pageRows.map((item) => {
        const building = item.buildingId ? buildingById.get(item.buildingId) : undefined;
        const renewalValue = normalize(item.renewal);
        return <tr key={item.id} className={building ? 'clickable-row' : ''} onClick={() => building && onOpen(building, 'Projetos', item.processId)}>
          <td><b>{item.buildingReference || 'Edificação não identificada'}</b><small className="table-subtext">{item.municipality || 'Município não informado'}</small><AccountSourceBadge name={item.sourceAccountName} paused={item.sourceAccountPaused} />{!building && item.remoteBuildingId ? <small className="table-subtext">Edificação fora da seleção atual</small> : !item.remoteBuildingId ? <small className="table-subtext">Solicitação sem edificação identificada</small> : null}</td>
          <td>{item.serviceType || 'Solicitação'}{renewalValue && !/^(n|nao|false|0|sem)$/.test(renewalValue) && <small className="table-subtext">Renovação · {item.renewal}</small>}{item.event && <small className="table-subtext">Evento · {item.event}</small>}</td>
          <td><b className="protocol-text">Solicitação · {item.requestNumber || 'Não informado'}</b><small className="table-subtext">Protocolo · {item.protocolNumber || 'Não informado'}</small>{item.acpProtocol && <small className="table-subtext">ACP · {item.acpProtocol}</small>}{item.avcbNumber && <small className="table-subtext">AVCB · {item.avcbNumber}</small>}</td>
          <td><StatusPill status={item.status || 'Sem status'}/></td><td>{formatDate(item.protocolDate)}</td><td>{item.notificationNumber || '—'}</td><td>{item.daeNumber || '—'}</td>
          <td><div className="request-row-actions"><button className="request-payments-button" type="button" onClick={(e) => { e.stopPropagation(); void loadPayments(item); }}>Pagamentos</button><button className="request-official-button" type="button" onClick={(e) => { e.stopPropagation(); void loadOfficialSummary(item); }}>Ver dados no Fênix</button>{building ? <button className="row-open" aria-label={`Abrir solicitação ${item.requestNumber || item.remoteId}`} onClick={(e) => { e.stopPropagation(); onOpen(building, 'Projetos', item.processId); }}><ArrowRight size={15} /></button> : item.remoteBuildingId ? <button className="text-link" type="button" onClick={(e) => { e.stopPropagation(); onManageBuildings(); }}>Selecionar edificação</button> : null}</div></td>
        </tr>;
      })}
      {!loading && !error && !pageRows.length && <tr><td colSpan={8} className="empty-row"><Search size={20} /><b>{requests.length ? 'Nenhuma solicitação encontrada' : 'Nenhuma solicitação sincronizada'}</b><span>{requests.length ? 'Ajuste os filtros e tente novamente.' : 'Atualize os dados do Fênix para carregar a lista da conta.'}</span></td></tr>}
      {loading && <tr><td colSpan={8} className="empty-row"><LoaderCircle size={18} className="spin" /><b>Carregando solicitações</b><span>Consultando a lista salva pela sincronização do Fênix.</span></td></tr>}
    </tbody></table></div>
    <div className="table-foot"><span>{filtered.length} solicitação{filtered.length === 1 ? '' : 'ões'} · origem: lista da conta no Fênix</span><div className="table-pagination"><button onClick={() => setPage((current) => Math.max(1, current - 1))} disabled={page <= 1}>Anterior</button><span>{page} / {pageCount}</span><button onClick={() => setPage((current) => Math.min(pageCount, current + 1))} disabled={page >= pageCount}>Próxima</button></div></div>
    {officialSummaryTarget && <div className="help-backdrop" onMouseDown={(event) => event.target === event.currentTarget && closeOfficialSummary()}><section className="help-dialog request-official-dialog" role="dialog" aria-modal="true" aria-labelledby="official-request-summary-title" aria-busy={officialSummaryLoading || projectDetailsLoading}>
      <header><div><span className="help-icon"><FileText size={20} /></span><div><h2 id="official-request-summary-title">Solicitação no Fênix</h2><p>{officialSummaryTarget.requestNumber || officialSummaryTarget.remoteId} · {officialSummaryTarget.sourceAccountName || 'Conta principal'}</p></div></div><button className="icon-button" type="button" onClick={closeOfficialSummary} aria-label="Fechar dados da solicitação"><X size={18} /></button></header>
      <nav className="request-detail-tabs" role="tablist" aria-label="Detalhes da solicitação">
        <button type="button" role="tab" aria-selected={requestDetailTab === 'summary'} className={requestDetailTab === 'summary' ? 'active' : ''} onClick={() => setRequestDetailTab('summary')}>Solicitação</button>
        <button type="button" role="tab" aria-selected={requestDetailTab === 'project'} className={requestDetailTab === 'project' ? 'active' : ''} onClick={() => setRequestDetailTab('project')}>Projeto</button>
        <button type="button" role="tab" aria-selected={requestDetailTab === 'responsibles'} className={requestDetailTab === 'responsibles' ? 'active' : ''} onClick={() => setRequestDetailTab('responsibles')}>Responsáveis técnicos</button>
        <button type="button" role="tab" aria-selected={requestDetailTab === 'history'} className={requestDetailTab === 'history' ? 'active' : ''} onClick={() => setRequestDetailTab('history')}>Histórico</button>
      </nav>
      {requestDetailTab === 'summary' ? officialSummaryLoading ? <div className="help-content"><section><LoaderCircle size={18} className="spin" /> Consultando a lista oficial do Fênix…</section></div> : officialSummaryError ? <div className="help-content"><section><div className="settings-message error" role="alert">{officialSummaryError}</div><button className="button button-outline" type="button" onClick={() => void loadOfficialSummary(officialSummaryTarget)}>Tentar novamente</button></section></div> : officialSummary ? <div className="help-content">
        <section><b>Resumo da linha oficial</b><p>Leitura atualizada da lista pessoal de solicitações; a ficha de projeto e seu histórico ficam nas outras abas.</p>
          <div className="request-official-fields">
            <div><small>Nº da solicitação</small><strong>{officialSummary.request.requestNumber || '—'}</strong></div>
            <div><small>Nº do protocolo</small><strong>{officialSummary.request.protocolNumber || '—'}</strong></div>
            <div><small>Identificador na lista</small><strong>{officialSummary.request.remoteId || '—'}</strong></div>
            <div><small>Edificação</small><strong>{officialSummary.request.buildingReference || '—'}</strong></div>
            <div><small>Município</small><strong>{officialSummary.request.municipality || '—'}</strong></div>
            <div><small>Tipo de serviço</small><strong>{officialSummary.request.serviceType || '—'}</strong></div>
            <div><small>Status</small><strong>{officialSummary.request.status || '—'}</strong></div>
            <div><small>Renovação</small><strong>{officialSummary.request.renewal || '—'}</strong></div>
            <div><small>Evento</small><strong>{officialSummary.request.event || '—'}</strong></div>
            <div><small>Data do protocolo</small><strong>{formatDate(officialSummary.request.protocolDate)}</strong></div>
            <div><small>Notificação</small><strong>{officialSummary.request.notificationNumber || '—'}</strong></div>
            <div><small>Protocolo ACP</small><strong>{officialSummary.request.acpProtocol || '—'}</strong></div>
            <div><small>AVCB</small><strong>{officialSummary.request.avcbNumber || '—'}</strong></div>
            <div><small>DAE</small><strong>{officialSummary.request.daeNumber || '—'}</strong></div>
          </div>
        </section>
        <section><b>Consulta oficial</b><p><strong>Conta:</strong> {officialSummary.sourceAccountName || 'Conta principal'}</p><p><strong>Consultado em:</strong> {formatDate(officialSummary.readAt)}</p></section>
      </div> : <div className="help-content"><section>O Fênix não retornou os dados da solicitação.</section></div> : projectDetailsLoading ? <div className="help-content"><section><LoaderCircle size={18} className="spin" /> Consultando o projeto vinculado no Fênix…</section></div> : projectDetailsError ? <div className="help-content"><section><div className="settings-message error" role="alert">{projectDetailsError}</div><button className="button button-outline" type="button" onClick={() => void loadProjectDetails(officialSummaryTarget)}>Tentar novamente</button></section></div> : projectDetails ? <div className="help-content">
        {requestDetailTab === 'project' && <section><b>Dados do Projeto Técnico</b><div className="request-project-fields">
          <div><small>Número do projeto</small><strong>{projectDetails.project.projectNumber || '—'}</strong></div><div><small>Tipo de projeto</small><strong>{projectDetails.project.projectType || '—'}</strong></div><div><small>Status oficial</small><strong>{projectDetails.project.status || '—'}</strong></div>
          <div><small>Edificação</small><strong>{projectDetails.project.building.reference || officialSummaryTarget.buildingReference || '—'}</strong></div><div><small>Endereço</small><strong>{projectDetails.project.building.address || '—'}</strong></div><div><small>Município</small><strong>{projectDetails.project.building.municipality || officialSummaryTarget.municipality || '—'}</strong></div>
          <div><small>Área total</small><strong>{formatArea(projectDetails.project.building.totalArea)}</strong></div><div><small>Área construída</small><strong>{formatArea(projectDetails.project.building.buildingArea)}</strong></div><div><small>Área a construir</small><strong>{formatArea(projectDetails.project.building.areaToBeBuilt)}</strong></div>
          <div><small>Pavimentos</small><strong>{projectDetails.project.building.floors ?? '—'}</strong></div><div><small>Altura</small><strong>{projectDetails.project.building.height || '—'}</strong></div><div><small>Atividade</small><strong>{projectDetails.project.activity || '—'}</strong></div>
          <div><small>Risco</small><strong>{projectDetails.project.risk || '—'}</strong></div><div><small>Proprietário</small><strong>{projectDetails.project.ownerName || '—'}</strong></div><div><small>Responsável</small><strong>{projectDetails.project.responsibleName || '—'}</strong></div>
        </div>
        {projectDetails.project.occupations.length > 0 && <div className="request-project-list"><b>Ocupação e divisão</b>{projectDetails.project.occupations.map((item, index) => <span key={`${item}-${index}`}>{item}</span>)}</div>}
        {projectDetails.project.securityMeasures.length > 0 && <div className="request-project-list"><b>Medidas de segurança</b>{projectDetails.project.securityMeasures.map((item, index) => <span key={`${item}-${index}`}>{item}</span>)}</div>}
        <p className="request-project-read-note">Dados lidos do detalhe do projeto e da edificação vinculada · {formatDate(projectDetails.readAt)}</p>
        </section>}
        {requestDetailTab === 'responsibles' && <section><b>Responsáveis técnicos</b>{projectDetails.project.technicalResponsibles.length ? <div className="request-project-responsibles">{projectDetails.project.technicalResponsibles.map((person, index) => <article key={`${person.name || 'responsavel'}-${person.registration || index}`}><strong>{person.name || 'Nome não informado'}</strong><span>{person.council || 'Conselho não informado'}{person.registration ? ` · ${person.registration}` : ''}</span>{person.role && <small>{person.role}</small>}</article>)}</div> : <p>O detalhe do projeto não retornou responsáveis técnicos identificáveis.</p>}</section>}
        {requestDetailTab === 'history' && <section><b>Histórico do Projeto Técnico</b>{projectDetails.project.history.length ? <div className="request-project-history">{projectDetails.project.history.map((event, index) => <article key={`${event.startedAt || 'etapa'}-${index}`}><span className={`request-project-history-dot ${event.current ? 'current' : ''}`} /><div><strong>{event.status}{event.current && <small>Atual</small>}</strong><span>{event.startedAt ? formatDate(event.startedAt) : 'Data não informada'}{event.endedAt ? ` · até ${formatDate(event.endedAt)}` : ''}</span></div></article>)}</div> : <p>O Fênix não retornou etapas de histórico para este projeto.</p>}</section>}
        <section><b>Origem</b><p><strong>Conta:</strong> {projectDetails.sourceAccountName}</p></section>
      </div> : <div className="help-content"><section>O Fênix não retornou dados para esta aba.</section></div>}
      <footer><button className="button button-outline" type="button" onClick={closeOfficialSummary}>Fechar</button></footer>
    </section></div>}
    {paymentsTarget && <div className="help-backdrop" onMouseDown={(event) => event.target === event.currentTarget && closePayments()}><section className="help-dialog request-payments-dialog" role="dialog" aria-modal="true" aria-labelledby="official-request-payments-title" aria-busy={paymentsLoading}>
      <header><div><span className="help-icon"><FileText size={20} /></span><div><h2 id="official-request-payments-title">Pagamentos da solicitação</h2><p>DAEs associados · consulta somente leitura</p></div></div><button className="icon-button" type="button" onClick={closePayments} aria-label="Fechar pagamentos"><X size={18} /></button></header>
      {paymentsLoading ? <div className="help-content"><section><LoaderCircle size={18} className="spin" /> Consultando os DAEs associados no Fênix…</section></div> : paymentsError ? <div className="help-content"><section><div className="settings-message error" role="alert">{paymentsError}</div><button className="button button-outline" type="button" onClick={() => void loadPayments(paymentsTarget)}>Tentar novamente</button></section></div> : officialPayments ? <div className="help-content">
        <section><b>DAEs vinculados</b><p>Dados retornados pelo Fênix em uma consulta somente leitura. A opção Abrir DAE leva a guia oficial à SEFAZ-BA; o Painel não processa pagamentos nem emite ou recalcula guias.</p>
          {officialPayments.daes.length ? <div className="request-payments-table-wrap"><table className="request-payments-table"><thead><tr><th>Nº do DAE</th><th>Tipo de taxa</th><th>Status</th><th>Vencimento</th><th>Valor devido</th><th>Valor pago</th><th>Data de pagamento</th><th>Guia</th></tr></thead><tbody>
            {officialPayments.daes.map((dae) => <tr key={dae.id}><td>{dae.number || '—'}</td><td>{dae.type || '—'}</td><td>{dae.status || '—'}</td><td>{formatDate(dae.dueDate)}</td><td>{dae.amountDue || '—'}</td><td>{dae.amountPaid || '—'}</td><td>{formatDate(dae.paymentDate)}</td><td>{dae.hasDocument && paymentsTarget ? <a className="button button-outline button-sm" href={`/api/requests/${encodeURIComponent(paymentsTarget.id)}/payments/${encodeURIComponent(dae.id)}/open`} target="_blank" rel="noopener noreferrer" aria-label={`Abrir o DAE ${dae.number || dae.id} na SEFAZ-BA`}>Abrir DAE</a> : '—'}</td></tr>)}
          </tbody></table></div> : <p>Nenhum DAE associado foi retornado para esta solicitação.</p>}
          <p><strong>Consultado em:</strong> {formatDate(officialPayments.readAt)}</p>
        </section>
      </div> : <div className="help-content"><section>O Fênix não retornou os pagamentos desta solicitação.</section></div>}
      <footer><button className="button button-outline" type="button" onClick={closePayments}>Fechar</button></footer>
    </section></div>}
  </section>;
}

function RequesterProfileWorkspace({ sourceAccounts, primaryProfile }: { sourceAccounts: Array<{ id: string; label: string }>; primaryProfile?: { name: string; email: string } }) {
  const [sourceAccountKey, setSourceAccountKey] = useState('primary');
  const [profileResponse, setProfileResponse] = useState<RequesterProfileResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const requestVersion = useRef(0);
  const loadProfile = useCallback(async (accountKey: string) => {
    const currentVersion = ++requestVersion.current;
    setLoading(true);
    setError('');
    setProfileResponse(null);
    try {
      const result = await api<RequesterProfileResponse>(`/api/fenix/requester-profile/${encodeURIComponent(accountKey)}`);
      if (currentVersion === requestVersion.current) setProfileResponse(result);
    } catch (reason) {
      if (currentVersion === requestVersion.current) setError(reason instanceof Error ? reason.message : 'Não foi possível consultar o perfil desta conta Fênix.');
    } finally {
      if (currentVersion === requestVersion.current) setLoading(false);
    }
  }, []);
  useEffect(() => {
    void loadProfile(sourceAccountKey);
    return () => { requestVersion.current += 1; };
  }, [loadProfile, sourceAccountKey]);

  const normalizedError = error.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('pt-BR');
  const accountPaused = /pausad|retome|retomar/.test(normalizedError);
  const accountNeedsReauthentication = /reconect|sessao|autentic/.test(normalizedError);
  const verification = profileResponse?.profile.verification;
  const recoveryLink = sourceAccountKey === 'primary'
    ? '/configuracoes?secao=perfil#settings-fenix-primary'
    : '/configuracoes?secao=perfil#settings-fenix-accounts';
  const recoveryLabel = accountPaused && accountNeedsReauthentication
    ? 'Retomar ou reconectar em Configurações'
    : accountPaused ? 'Retomar conta em Configurações' : sourceAccountKey === 'primary' ? 'Reconectar conta principal' : 'Reconectar conta em Configurações';

  return <section className="building-section requester-profile-workspace">
    <div className="requester-profile-toolbar">
      <div><span className="section-kicker">CONTA DO SOLICITANTE</span><h2>Dados do perfil</h2><p>Consulta somente leitura do perfil e da verificação de autenticidade.</p></div>
      <label>Conta Fênix<select value={sourceAccountKey} onChange={(event) => { setLoading(true); setError(''); setProfileResponse(null); setSourceAccountKey(event.target.value); }}><option value="primary">Conta principal</option>{sourceAccounts.map((account) => <option key={account.id} value={account.id}>{account.label}</option>)}</select></label>
    </div>
    {loading ? <section className="requester-profile-state" aria-busy="true"><LoaderCircle size={18} className="spin" /><span>Consultando perfil da conta Fênix…</span></section> : error ? <section className="requester-profile-state requester-profile-error"><div className="settings-message error" role="alert">{error}</div><div className="requester-profile-error-actions"><button className="button button-outline" type="button" onClick={() => void loadProfile(sourceAccountKey)}><RefreshCw size={14} /> Tentar novamente</button>{(accountPaused || accountNeedsReauthentication) && <Link className="button button-outline" to={recoveryLink}>{recoveryLabel}</Link>}</div></section> : profileResponse ? <>
      <div className="requester-profile-card">
        <div className="requester-profile-card-heading"><span className="requester-profile-icon"><User size={19} /></span><div><span className="section-kicker">IDENTIFICAÇÃO</span><h3>Dados pessoais</h3></div></div>
        <div className="requester-profile-fields">
          <div><small>Nome</small><strong>{profileResponse.profile.name || (sourceAccountKey === 'primary' ? primaryProfile?.name : '') || '—'}</strong></div>
          <div><small>E-mail</small><strong>{profileResponse.profile.email || (sourceAccountKey === 'primary' ? primaryProfile?.email : '') || '—'}</strong></div>
          <div><small>Telefone</small><strong>{profileResponse.profile.telephone || '—'}</strong></div>
        </div>
      </div>
      <div className="requester-profile-card">
        <div className="requester-profile-card-heading"><span className="requester-profile-icon"><ShieldCheck size={19} /></span><div><span className="section-kicker">AUTENTICIDADE</span><h3>Verificação de autenticidade</h3></div></div>
        {verification ? <div className="requester-profile-fields requester-verification-fields">
          <div><small>Status</small><strong>{verification.status || 'Não informado'}</strong></div>
          <div><small>Estado</small><strong>{verification.active === null ? 'Não informado' : verification.active ? 'Ativa' : 'Inativa'}</strong></div>
          <div><small>Documentos registrados</small><strong>{Number.isFinite(verification.documentCount) ? verification.documentCount : '—'}</strong></div>
          <div><small>Criada em</small><strong>{formatDate(verification.createdAt)}</strong></div>
          <div><small>Atualizada em</small><strong>{formatDate(verification.updatedAt)}</strong></div>
          <div><small>Iniciada em</small><strong>{formatDate(verification.startTime)}</strong></div>
        </div> : <p className="requester-profile-empty">Não há dados de verificação de autenticidade disponíveis para esta conta.</p>}
      </div>
    </> : null}
  </section>;
}

function RequesterSurveysWorkspace({ sourceAccounts }: { sourceAccounts: Array<{ id: string; label: string }> }) {
  const [surveys, setSurveys] = useState<RequesterSurvey[]>([]);
  const [warning, setWarning] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [reloadVersion, setReloadVersion] = useState(0);
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState('all');
  const [accountKey, setAccountKey] = useState('all');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [page, setPage] = useState(1);
  const pageSize = 25;

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    setWarning('');
    setSurveys([]);
    api<RequesterSurveysResponse>('/api/fenix/vistorias')
      .then((result) => {
        if (!active) return;
        const rows = Array.isArray(result.vistorias) ? result.vistorias : [];
        setSurveys(rows);
        const warningMessages = [...new Set((result.warnings || []).map((item) => item.message).filter(Boolean))];
        setWarning(warningMessages.join(' ') || (result.partial ? 'Uma ou mais contas não puderam ser consultadas; a lista pode estar parcial.' : ''));
      })
      .catch((reason) => {
        if (active) setError(reason instanceof Error ? reason.message : 'Não foi possível carregar as vistorias do Fênix.');
      })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [reloadVersion]);

  const normalize = (value: string) => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('pt-BR').trim();
  const statusOptions = [...new Set(surveys.map((item) => item.status).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'pt-BR'));
  const filtered = surveys.filter((item) => {
    const text = [item.requestNumber, item.protocolNumber, item.type, item.status, item.buildingReference, item.address, item.municipality, item.sourceAccountName].join(' ');
    const date = dateKeyInBahia(item.date);
    const matchesDate = (!dateFrom && !dateTo) || Boolean(date && (!dateFrom || date >= dateFrom) && (!dateTo || date <= dateTo));
    return (status === 'all' || normalize(item.status) === normalize(status))
      && (accountKey === 'all' || item.sourceAccountKey === accountKey)
      && matchesDate
      && (!query.trim() || normalize(text).includes(normalize(query)));
  });
  useEffect(() => setPage(1), [status, accountKey, dateFrom, dateTo, query]);
  const pageCount = Math.max(1, Math.ceil(filtered.length / pageSize));
  const pageRows = filtered.slice((page - 1) * pageSize, page * pageSize);
  const clearFilters = () => { setQuery(''); setStatus('all'); setAccountKey('all'); setDateFrom(''); setDateTo(''); };

  return <section className="building-section request-workspace survey-workspace">
    <div className="section-title-row"><div><h2>Vistorias <span>{filtered.length}</span></h2><p>Consulta somente leitura das vistorias vinculadas às suas solicitações pessoais no Fênix.</p></div><button className="button button-outline button-sm" type="button" onClick={() => setReloadVersion((value) => value + 1)} disabled={loading} aria-busy={loading}>{loading ? <LoaderCircle size={14} className="spin" /> : <RefreshCw size={14} />} {loading ? 'Consultando…' : 'Atualizar lista'}</button></div>
    <div className="request-filter-grid survey-filter-grid">
      <label>Status<select value={status} onChange={(event) => setStatus(event.target.value)}><option value="all">Todos</option>{statusOptions.map((item) => <option value={item} key={item}>{item}</option>)}</select></label>
      <label>Conta Fênix<select value={accountKey} onChange={(event) => setAccountKey(event.target.value)}><option value="all">Todas as contas</option><option value="primary">Conta principal</option>{sourceAccounts.map((account) => <option value={account.id} key={account.id}>{account.label}</option>)}</select></label>
      <label>Data a partir de<input type="date" value={dateFrom} onChange={(event) => setDateFrom(event.target.value)} /></label>
      <label>Data até<input type="date" value={dateTo} onChange={(event) => setDateTo(event.target.value)} /></label>
      <label className="request-search-field">Buscar<input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Solicitação, protocolo, serviço, edificação ou município" /></label>
      <button className="button button-outline button-sm survey-clear-filters" type="button" onClick={clearFilters} disabled={!query && status === 'all' && accountKey === 'all' && !dateFrom && !dateTo}>Limpar filtros</button>
    </div>
    {warning && <div className="service-list-warning" role="status"><Info size={16} /><span><b>A lista pode estar incompleta.</b> {warning}</span></div>}
    {error && <div className="settings-message error" role="alert">{error} <button className="text-link" type="button" onClick={() => setReloadVersion((value) => value + 1)} disabled={loading}>{loading ? 'Consultando…' : 'Tentar novamente'}</button></div>}
    <div className="table-wrap"><table className="request-table survey-table"><thead><tr><th>Nº DA SOLICITAÇÃO</th><th>Nº DO PROTOCOLO</th><th>TIPO DE SERVIÇO</th><th>STATUS</th><th>DATA</th><th>EDIFICAÇÃO</th><th>MUNICÍPIO</th><th>CONTA</th></tr></thead><tbody>
      {pageRows.map((item) => <tr key={`${item.sourceAccountKey}-${item.id}`}>
        <td><b>{item.requestNumber || '—'}</b></td><td>{item.protocolNumber || '—'}</td><td>{item.type || '—'}</td><td><StatusPill status={item.status || 'Sem status'} /></td><td>{formatDate(item.date)}</td><td title={item.address || undefined}>{item.buildingReference || item.address || '—'}</td><td>{item.municipality || '—'}</td><td>{item.sourceAccountName || 'Conta não identificada'}</td>
      </tr>)}
      {!loading && !error && !pageRows.length && <tr><td colSpan={8} className="empty-row"><Search size={20} /><b>{surveys.length ? 'Nenhuma vistoria encontrada' : 'Nenhuma vistoria retornada'}</b><span>{surveys.length ? 'Ajuste os filtros e tente novamente.' : 'A lista oficial não retornou vistorias vinculadas às solicitações da sua conta.'}</span></td></tr>}
      {loading && <tr><td colSpan={8} className="empty-row"><LoaderCircle size={18} className="spin" /><b>Carregando vistorias</b><span>Consultando as contas Fênix acompanhadas.</span></td></tr>}
    </tbody></table></div>
    <div className="table-foot"><span>{filtered.length} vistoria{filtered.length === 1 ? '' : 's'} · consulta somente leitura</span><div className="table-pagination"><button type="button" onClick={() => setPage((current) => Math.max(1, current - 1))} disabled={page <= 1}>Anterior</button><span>{page} / {pageCount}</span><button type="button" onClick={() => setPage((current) => Math.min(pageCount, current + 1))} disabled={page >= pageCount}>Próxima</button></div></div>
  </section>;
}

function FenixServiceListWorkspace({ kind, processes, buildings, onOpen }: {
  kind: 'sap-migrations' | 'remanejamentos';
  processes: DashboardProcess[];
  buildings: Building[];
  onOpen: (building: Building, tab?: string, processId?: string) => void;
}) {
  const [rows, setRows] = useState<Array<SapMigrationRecord | RemanejamentoRecord>>([]);
  const [warning, setWarning] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [reloadVersion, setReloadVersion] = useState(0);
  const [status, setStatus] = useState('all');
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);
  const [detailOpen, setDetailOpen] = useState(false);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState('');
  const [detailTarget, setDetailTarget] = useState<ServiceDetailTarget | null>(null);
  const [serviceDetail, setServiceDetail] = useState<{ kind: 'sap-migrations'; record: SapMigrationDetail } | { kind: 'remanejamentos'; record: RemanejamentoDetail } | null>(null);
  const detailRequestVersion = useRef(0);
  const pageSize = 25;
  const isSapMigration = kind === 'sap-migrations';
  const title = isSapMigration ? 'Migrações SAP' : 'Remanejamentos';
  const endpoint = isSapMigration ? '/api/fenix/migracoes-sap' : '/api/fenix/remanejamentos';

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    setWarning('');
    api<{ migrations?: SapMigrationRecord[]; migracoes?: SapMigrationRecord[]; remanejamentos?: RemanejamentoRecord[]; warning?: string | null; partial?: boolean; warnings?: Array<{ accountName?: string; message?: string }> }>(endpoint)
      .then((result) => {
        if (!active) return;
        if (isSapMigration) {
          setRows((result.migrations || result.migracoes || []).map((item) => ({ ...item, account: item.account || item.sourceAccountName || '' })));
        } else {
          setRows((result.remanejamentos || []).map((item) => ({ ...item, account: item.account || item.sourceAccountName || '' })));
        }
        const warningMessages = [result.warning || '', ...(result.warnings || []).map((item) => [item.accountName, item.message].filter(Boolean).join(': '))].filter(Boolean);
        setWarning([...new Set(warningMessages)].join(' ') || (result.partial ? 'Uma ou mais contas não puderam ser consultadas.' : ''));
      })
      .catch((reason) => {
        if (active) setError(reason instanceof Error ? reason.message : `Não foi possível carregar ${title.toLocaleLowerCase('pt-BR')}.`);
      })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [endpoint, isSapMigration, reloadVersion, title]);

  const normalize = (value: string) => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('pt-BR').trim();
  const statusOptions = [...new Set(rows.map((item) => item.status).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'pt-BR'));
  const filtered = rows.filter((item) => {
    const text = 'projectNumber' in item
      ? [item.projectNumber, item.requestNumber, item.sapProtocol, item.status, item.account].join(' ')
      : [item.requestNumber, item.protocolNumber, item.reference, item.municipality, item.status, item.account].join(' ');
    return (status === 'all' || normalize(item.status) === normalize(status)) && (!query.trim() || normalize(text).includes(normalize(query)));
  });
  useEffect(() => setPage(1), [status, query, kind]);
  const pageCount = Math.max(1, Math.ceil(filtered.length / pageSize));
  const pageRows = filtered.slice((page - 1) * pageSize, page * pageSize);
  const colSpan = 8;
  const findLinkedTarget = (linkedProcessId?: string | null) => {
    if (!linkedProcessId) return undefined;
    const process = processes.find((item) => item.id === linkedProcessId);
    const building = process && buildings.find((item) => item.id === process.buildingId);
    return process && building ? { process, building } : undefined;
  };
  useEffect(() => {
    detailRequestVersion.current += 1;
    setDetailOpen(false);
    setDetailLoading(false);
    setDetailTarget(null);
    setServiceDetail(null);
    setDetailError('');
  }, [kind]);
  async function loadServiceDetail(target: ServiceDetailTarget) {
    const requestVersion = ++detailRequestVersion.current;
    setDetailLoading(true);
    setDetailError('');
    const detailEndpoint = `${endpoint}/${encodeURIComponent(target.sourceAccountKey)}/${encodeURIComponent(target.id)}`;
    try {
      if (target.kind === 'sap-migrations') {
        const result = await api<{ migration?: SapMigrationDetail }>(detailEndpoint);
        if (!result.migration) throw new Error('O Fênix não retornou o detalhe desta migração SAP.');
        if (requestVersion !== detailRequestVersion.current) return;
        setServiceDetail({ kind: 'sap-migrations', record: result.migration });
      } else {
        const result = await api<{ remanejamento?: RemanejamentoDetail }>(detailEndpoint);
        if (!result.remanejamento) throw new Error('O Fênix não retornou o detalhe deste remanejamento.');
        if (requestVersion !== detailRequestVersion.current) return;
        setServiceDetail({ kind: 'remanejamentos', record: result.remanejamento });
      }
    } catch {
      if (requestVersion === detailRequestVersion.current) setDetailError('Não foi possível carregar os detalhes deste registro. Tente novamente.');
    } finally {
      if (requestVersion === detailRequestVersion.current) setDetailLoading(false);
    }
  }
  function openServiceDetail(item: SapMigrationRecord | RemanejamentoRecord) {
    if (!item.sourceAccountKey || !item.id) return;
    const target = { kind, sourceAccountKey: item.sourceAccountKey, id: item.id };
    setDetailTarget(target);
    setServiceDetail(null);
    setDetailError('');
    setDetailOpen(true);
    void loadServiceDetail(target);
  }
  function closeServiceDetail() {
    detailRequestVersion.current += 1;
    setDetailOpen(false);
    setDetailLoading(false);
    setDetailTarget(null);
    setServiceDetail(null);
    setDetailError('');
  }
  const serviceDetailTitle = detailTarget?.kind === 'sap-migrations' ? 'Detalhes da migração SAP' : 'Detalhes do remanejamento';

  return <section className="building-section request-workspace service-list-workspace">
    <div className="section-title-row"><div><h2>{title} <span>{filtered.length}</span></h2><p>Lista somente leitura retornada pelas contas Fênix acompanhadas.</p></div><button className="button button-outline button-sm" type="button" onClick={() => setReloadVersion((value) => value + 1)} disabled={loading} aria-busy={loading}>{loading ? <LoaderCircle size={14} className="spin" /> : <RefreshCw size={14} />} {loading ? 'Consultando…' : 'Atualizar lista'}</button></div>
    <div className="request-filter-grid service-list-filter-grid">
      <label>Status<select value={status} onChange={(event) => setStatus(event.target.value)}><option value="all">Todos</option>{statusOptions.map((item) => <option value={item} key={item}>{item}</option>)}</select></label>
      <label>Buscar<input value={query} onChange={(event) => setQuery(event.target.value)} placeholder={isSapMigration ? 'Projeto, solicitação, protocolo SAP ou conta' : 'Solicitação, protocolo, edificação, município ou conta'} /></label>
    </div>
    {warning && <div className="service-list-warning" role="status"><Info size={16} /><span><b>A lista pode estar incompleta.</b> {warning}</span></div>}
    {error && <div className="settings-message error" role="alert">{error} <button className="text-link" type="button" onClick={() => setReloadVersion((value) => value + 1)} disabled={loading}>{loading ? 'Consultando…' : 'Tentar novamente'}</button></div>}
    <div className="table-wrap"><table className="request-table service-list-table"><thead><tr>{isSapMigration ? <><th>Nº DO PROJETO</th><th>Nº DA SOLICITAÇÃO</th><th>PROTOCOLO SAP</th><th>STATUS</th><th>CRIADA EM</th><th>ATUALIZADA EM</th><th>CONTA</th></> : <><th>Nº DA SOLICITAÇÃO</th><th>Nº DO PROTOCOLO</th><th>EDIFICAÇÃO</th><th>MUNICÍPIO</th><th>ÁREA TOTAL</th><th>STATUS</th><th>CONTA</th></>}<th></th></tr></thead><tbody>
      {pageRows.map((item) => {
        const linkedTarget = findLinkedTarget(item.linkedProcessId);
        return <tr key={`${item.sourceAccountKey || item.account || 'fenix'}-${item.id}`}>
          {'projectNumber' in item ? <>
            <td><b>{item.projectNumber || '—'}</b></td><td>{item.requestNumber || '—'}</td><td>{item.sapProtocol || '—'}</td><td><StatusPill status={item.status || 'Sem status'} /></td><td>{formatDate(item.createdAt)}</td><td>{formatDate(item.updatedAt)}</td><td>{item.account || 'Conta não identificada'}</td>
          </> : <>
            <td><b>{item.requestNumber || '—'}</b></td><td>{item.protocolNumber || '—'}</td><td>{item.reference || 'Edificação não identificada'}</td><td>{item.municipality || '—'}</td><td>{formatArea(item.totalArea)}</td><td><StatusPill status={item.status || 'Sem status'} /></td><td>{item.account || 'Conta não identificada'}</td>
          </>}
          <td><div className="row-actions"><button className="button button-outline button-sm" type="button" disabled={!item.sourceAccountKey || !item.id} title={!item.sourceAccountKey || !item.id ? 'Detalhe indisponível sem a conta e o identificador do registro.' : `Consultar detalhe de ${title.toLocaleLowerCase('pt-BR')}`} aria-label={`Ver detalhes de ${title.toLocaleLowerCase('pt-BR')}`} onClick={() => openServiceDetail(item)}>Ver detalhes</button>{item.linkedProcessId && linkedTarget ? <button className="row-open" type="button" aria-label="Abrir ficha do processo relacionado" onClick={() => onOpen(linkedTarget.building, 'Projetos', linkedTarget.process.id)}><ArrowRight size={15} /></button> : item.linkedProcessId ? <small className="table-subtext">Ficha não carregada</small> : <span>—</span>}</div></td>
        </tr>;
      })}
      {!loading && !error && !pageRows.length && <tr><td colSpan={colSpan} className="empty-row"><Search size={20} /><b>{rows.length ? `Nenhum item encontrado em ${title.toLocaleLowerCase('pt-BR')}` : `Nenhum item de ${title.toLocaleLowerCase('pt-BR')} sincronizado`}</b><span>{rows.length ? 'Ajuste o status ou a busca e tente novamente.' : 'Atualize os dados das contas Fênix para consultar a lista.'}</span></td></tr>}
      {loading && <tr><td colSpan={colSpan} className="empty-row"><LoaderCircle size={18} className="spin" /><b>Carregando {title.toLocaleLowerCase('pt-BR')}</b><span>Consultando os registros retornados pelo Fênix.</span></td></tr>}
    </tbody></table></div>
    <div className="table-foot"><span>{filtered.length} registro{filtered.length === 1 ? '' : 's'} · consulta somente leitura</span><div className="table-pagination"><button onClick={() => setPage((current) => Math.max(1, current - 1))} disabled={page <= 1}>Anterior</button><span>{page} / {pageCount}</span><button onClick={() => setPage((current) => Math.min(pageCount, current + 1))} disabled={page >= pageCount}>Próxima</button></div></div>
    {detailOpen && <div className="help-backdrop" onMouseDown={(event) => event.target === event.currentTarget && closeServiceDetail()}><section className="help-dialog" role="dialog" aria-modal="true" aria-labelledby="fenix-service-detail-title" aria-busy={detailLoading}>
      <header><div><span className="help-icon"><FileText size={20} /></span><div><h2 id="fenix-service-detail-title">{serviceDetailTitle}</h2><p>Detalhe consultado na conta Fênix vinculada.</p></div></div><button className="icon-button" type="button" onClick={closeServiceDetail} aria-label="Fechar detalhes"><X size={18} /></button></header>
      {detailLoading ? <div className="help-content"><section><LoaderCircle size={18} className="spin" /> Consultando detalhes no Fênix…</section></div> : detailError ? <div className="help-content"><section><div className="settings-message error" role="alert">{detailError}</div><button className="button button-outline" type="button" disabled={!detailTarget} onClick={() => detailTarget && void loadServiceDetail(detailTarget)}>Tentar novamente</button></section></div> : serviceDetail?.kind === 'sap-migrations' ? <div className="help-content">
        <section><b>Dados da migração</b><p><strong>Status:</strong> {serviceDetail.record.status || '—'}</p><p><strong>Protocolo SAP:</strong> {serviceDetail.record.sapProtocol || '—'}</p><p><strong>Nº do projeto:</strong> {serviceDetail.record.projectNumber || '—'}</p><p><strong>Nº da solicitação:</strong> {serviceDetail.record.requestNumber || '—'}</p><p><strong>Nº do protocolo:</strong> {serviceDetail.record.protocolNumber || '—'}</p><p><strong>Criada em:</strong> {formatDate(serviceDetail.record.createdAt)}</p><p><strong>Atualizada em:</strong> {formatDate(serviceDetail.record.updatedAt)}</p></section>
        <section><b>Documentos</b>{serviceDetail.record.documents?.length ? serviceDetail.record.documents.map((document, index) => <p key={`${document.name}-${document.type}-${index}`}><strong>{document.name || 'Documento'}</strong><br />{document.type || 'Tipo não informado'} · Criado em {formatDate(document.createdAt)} · Atualizado em {formatDate(document.updatedAt)}</p>) : <p>Nenhum documento listado.</p>}</section>
      </div> : serviceDetail?.kind === 'remanejamentos' ? <div className="help-content">
        <section><b>Dados do remanejamento</b><p><strong>Status:</strong> {serviceDetail.record.status || '—'}</p><p><strong>Nº da solicitação:</strong> {serviceDetail.record.requestNumber || '—'}</p><p><strong>Nº do protocolo:</strong> {serviceDetail.record.protocolNumber || '—'}</p><p><strong>Edificação:</strong> {serviceDetail.record.reference || '—'}</p><p><strong>Município:</strong> {serviceDetail.record.municipality || '—'}</p><p><strong>Área total:</strong> {formatArea(serviceDetail.record.totalArea)}</p></section>
        <section><b>Documentos</b>{serviceDetail.record.documents?.length ? serviceDetail.record.documents.map((document, index) => <p key={`${document.name}-${document.type}-${index}`}><strong>{document.name || 'Documento'}</strong><br />{document.type || 'Tipo não informado'}</p>) : <p>Nenhum documento listado.</p>}</section>
      </div> : <div className="help-content"><section>O Fênix não retornou os dados de detalhe.</section></div>}
    </section></div>}
  </section>;
}

function RenewalsWorkspace({ records, sourceAccounts, list, onListChange, windowMonths, onWindowChange, onSaveWindow, savingWindow, error, updatingId, onDisposition, onOpen, loading }: {
  records: RenewalRecord[]; list: 'active' | 'archived'; onListChange: (list: 'active' | 'archived') => void;
  sourceAccounts: Array<{ id: string; label: string }>;
  windowMonths: number; onWindowChange: (months: number) => void; onSaveWindow: () => void; savingWindow: boolean;
  error: string; updatingId: string; onDisposition: (item: RenewalRecord, disposition: 'archived' | 'lost' | 'active') => void;
  onOpen: (buildingId: string, processId: string) => void;
  loading?: boolean;
}) {
  const [search, setSearch] = useState('');
  const [sourceFilter, setSourceFilter] = useState('all');
  const [situation, setSituation] = useState('all');
  const [month, setMonth] = useState('all');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  useEffect(() => { setSearch(''); setSourceFilter('all'); setSituation('all'); setMonth('all'); setDateFrom(''); setDateTo(''); }, [list]);
  const dateLabel = (value: string) => new Intl.DateTimeFormat('pt-BR', { dateStyle: 'medium', timeZone: 'America/Bahia' }).format(new Date(value));
  const dispositionLabel = (item: RenewalRecord) => item.disposition === 'lost' ? 'Perdido' : item.disposition === 'archived' ? 'Arquivado' : item.severity === 'overdue' ? `Vencido há ${Math.abs(item.daysUntilRenewal)} dia${Math.abs(item.daysUntilRenewal) === 1 ? '' : 's'}` : item.severity === 'urgent' ? 'No limite' : item.severity === 'attention' ? 'Prazo próximo' : 'Dentro do prazo';
  const badgeClass = (item: RenewalRecord) => item.disposition === 'lost' ? 'lost-state' : item.disposition === 'archived' ? 'archived-state' : item.severity;
  const normalize = (value: string) => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('pt-BR');
  const filteredRecords = records.filter((item) => {
    const renewalDate = dateKeyInBahia(item.renewalAt);
    const text = normalize(`${item.buildingReference} ${item.municipality} ${item.sourceAccountName || ''} ${item.protocol} ${item.type} ${item.status} ${item.stage} ${dispositionLabel(item)}`);
    const matchesSearch = !search.trim() || text.includes(normalize(search.trim()));
    const matchesSource = sourceFilter === 'all' || (sourceFilter === 'primary' ? !item.sourceConnectionId : item.sourceConnectionId === sourceFilter);
    const matchesSituation = situation === 'all' || (situation === 'lost' ? item.disposition === 'lost' : situation === 'archived' ? item.disposition === 'archived' : item.severity === situation);
    const matchesMonth = month === 'all' || renewalDate.slice(5, 7) === month;
    const matchesDate = (!dateFrom || (renewalDate && renewalDate >= dateFrom)) && (!dateTo || (renewalDate && renewalDate <= dateTo));
    return matchesSearch && matchesSource && matchesSituation && matchesMonth && matchesDate;
  });
  const hasFilters = Boolean(search || sourceFilter !== 'all' || situation !== 'all' || month !== 'all' || dateFrom || dateTo);
  const clearFilters = () => { setSearch(''); setSourceFilter('all'); setSituation('all'); setMonth('all'); setDateFrom(''); setDateTo(''); };
  const exportRows: ExcelCell[][] = filteredRecords.map((item) => [item.sourceAccountName || 'Conta principal', item.buildingReference, item.municipality, item.protocol, item.type, item.status, item.stage, dateLabel(item.homologatedAt), dateLabel(item.renewalAt), dispositionLabel(item)]);
  const exportColumns = ['Conta Fênix', 'Edificação', 'Município', 'Protocolo', 'Tipo', 'Status', 'Etapa', 'Homologado em', 'Renovação em', 'Situação'];
  return <section className="renewal-section">
    <div className="section-title-row">
      <div><h2>{list === 'active' ? 'Renovações a acompanhar' : 'Arquivados e perdidos'} <span>{records.length}</span></h2><p>{list === 'active' ? 'Certificados dentro da janela configurada, com base na homologação do Fênix.' : 'Itens guardados ou marcados como perdidos; eles não aparecem na lista ativa.'}</p></div>
      <div className="renewal-window-control"><label>Exibir próximos <input type="number" min="1" max="24" value={windowMonths} disabled={list === 'archived'} onChange={(event) => onWindowChange(Number(event.target.value))} /> meses</label><button className="button button-outline" disabled={savingWindow || list === 'archived' || windowMonths < 1 || windowMonths > 24} onClick={onSaveWindow}>{savingWindow ? <LoaderCircle size={14} className="spin" /> : <Check size={14} />} Salvar</button><ExcelExportButton filename={`fenix-renovacoes-${list}`} sheetName={list === 'active' ? 'Renovações' : 'Arquivados'} columns={exportColumns} rows={exportRows} /><button className="button button-outline renewal-toggle" onClick={() => onListChange(list === 'active' ? 'archived' : 'active')}>{list === 'active' ? <><Archive size={14} /> Arquivados</> : <><CalendarClock size={14} /> Renovar</>}</button></div>
    </div>
    {error && <div className="settings-message error">{error}</div>}
    {list === 'active' && <ul className="renewal-legend"><li><i className="normal" /> <b>Verde:</b> Dentro do prazo (Normal/Seguro)</li><li><i className="attention" /> <b>Amarelo/Laranja:</b> Prazo próximo (Atenção)</li><li><i className="urgent" /> <b>Vermelho:</b> No limite do prazo (Alerta/Urgência)</li><li><i className="overdue" /> <b>Preto ou Roxo:</b> Prazo perdido (Vencido)</li></ul>}
    <div className="table-toolbar renewal-filters"><div className="renewal-filter-controls"><DateRangePicker from={dateFrom} to={dateTo} onApply={(from, to) => { setDateFrom(from); setDateTo(to); }} label="Renovação" /><label>Situação<select value={situation} onChange={(event) => setSituation(event.target.value)}><option value="all">Todas</option>{list === 'active' ? <><option value="normal">Dentro do prazo</option><option value="attention">Prazo próximo</option><option value="urgent">No limite</option><option value="overdue">Vencidas</option></> : <><option value="archived">Arquivados</option><option value="lost">Perdidos</option></>}</select></label><label>Mês<select value={month} onChange={(event) => setMonth(event.target.value)}><option value="all">Todos</option>{Array.from({ length: 12 }, (_, index) => { const value = String(index + 1).padStart(2, '0'); const label = new Intl.DateTimeFormat('pt-BR', { month: 'long', timeZone: 'UTC' }).format(new Date(Date.UTC(2026, index, 1))); return <option key={value} value={value}>{label}</option>; })}</select></label>{sourceAccounts.length > 0 && <label className="source-filter-label">Conta<select value={sourceFilter} onChange={(event) => setSourceFilter(event.target.value)}><option value="all">Todas</option><option value="primary">Conta principal</option>{sourceAccounts.map((account) => <option key={account.id} value={account.id}>{account.label}</option>)}</select></label>}{hasFilters && <button className="text-link renewal-clear-filters" onClick={clearFilters}>Limpar filtros</button>}</div><label className="search-box renewal-search"><Search size={15} /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Buscar edificação, município ou processo..." aria-label="Buscar renovações" /></label><span className="renewal-result-count">Exibindo {filteredRecords.length} de {records.length}</span></div>
    <div className="table-wrap">
      {loading ? (
        <>
          <div style={{ padding: '14px 16px 12px' }}>
            <WordCarouselLoader
              prefix="Calculando"
              words={["vencimentos de AVCB e CLCB", "janelas de renovação", "certificados homologados", "prazos prioritários"]}
            />
          </div>
          <table>
            <thead><tr><th>EDIFICAÇÃO</th><th>MUNICÍPIO</th><th>PROCESSO</th><th>HOMOLOGADO EM</th><th>RENOVAÇÃO EM</th><th>SITUAÇÃO</th><th>AÇÕES</th></tr></thead>
            <TableRowsSkeleton rows={5} cols={7} />
          </table>
        </>
      ) : (
        <table>
          <thead><tr><th>EDIFICAÇÃO</th><th>MUNICÍPIO</th><th>PROCESSO</th><th>HOMOLOGADO EM</th><th>RENOVAÇÃO EM</th><th>SITUAÇÃO</th><th>AÇÕES</th></tr></thead>
          <tbody>
            {filteredRecords.map((item) => <tr key={item.id} className="clickable-row" onClick={() => onOpen(item.buildingId, item.id)}>
              <td><b>{item.buildingReference}</b><AccountSourceBadge name={item.sourceAccountName} paused={item.sourceAccountPaused} /></td><td>{item.municipality || '—'}</td><td><b className="protocol-text">{item.protocol || 'Sem protocolo'}</b><small className="table-subtext">{item.type}</small></td><td>{dateLabel(item.homologatedAt)}</td><td>{dateLabel(item.renewalAt)}</td>
              <td><span className={`renewal-badge ${badgeClass(item)}`}>{dispositionLabel(item)}</span></td>
              <td><div className="renewal-row-actions" onClick={(event) => event.stopPropagation()}>{list === 'active' ? <><button disabled={Boolean(updatingId)} title="Arquivar renovação" aria-label="Arquivar renovação" onClick={() => onDisposition(item, 'archived')}><Archive size={15} /></button><button disabled={Boolean(updatingId)} title="Marcar como perdido" aria-label="Marcar como perdido" onClick={() => onDisposition(item, 'lost')}><UserX size={15} /></button></> : <><button disabled={Boolean(updatingId)} title="Reativar renovação" aria-label="Reativar renovação" onClick={() => onDisposition(item, 'active')}><RotateCcw size={15} /></button><button disabled={Boolean(updatingId)} title={item.disposition === 'lost' ? 'Mover para arquivados' : 'Marcar como perdido'} aria-label={item.disposition === 'lost' ? 'Mover para arquivados' : 'Marcar como perdido'} onClick={() => onDisposition(item, item.disposition === 'lost' ? 'archived' : 'lost')}>{item.disposition === 'lost' ? <Archive size={15} /> : <UserX size={15} />}</button></>}</div></td>
            </tr>)}
            {!filteredRecords.length && <tr><td colSpan={7} className="empty-row">{records.length ? <><Search size={20} /><b>Nenhum resultado para esses filtros</b><span>Altere a pesquisa, o período, o mês ou a situação.</span></> : <><CalendarClock size={20} /><b>{list === 'active' ? 'Nenhuma renovação na janela' : 'Nenhum item arquivado'}</b><span>{list === 'active' ? 'A lista considera AVCBs e CLCBs homologados com histórico sincronizado.' : 'Ao arquivar ou marcar como perdido, o processo aparecerá aqui.'}</span></>}</td></tr>}
          </tbody>
        </table>
      )}
    </div>
  </section>;
}

function DashboardPage() {
  const { data, error, loading, refresh } = useDashboard();
  const location = useLocation();
  const navigate = useNavigate();
  const view = new URLSearchParams(location.search).get('view') || 'overview';
  useEffect(() => {
    if (view === 'profile') {
      navigate('/configuracoes?secao=perfil', { replace: true });
    } else if (view === 'settings') {
      const hash = location.hash || '#settings-fenix-primary';
      navigate(`/configuracoes?secao=perfil${hash}`, { replace: true });
    }
  }, [view, location.hash, navigate]);
  const [filter, setFilter] = useState('Todas');
  const [searchFilters, setSearchFilters] = useState<BuildingSearchFilter[]>([]);
  const [buildingSearchQuery, setBuildingSearchQuery] = useState('');
  const [appliedBuildingDateFrom, setAppliedBuildingDateFrom] = useState('');
  const [appliedBuildingDateTo, setAppliedBuildingDateTo] = useState('');
  const [page, setPage] = useState(1);
  const [buildingPageSize, setBuildingPageSize] = useState<number | 'all'>(50);
  const [syncing, setSyncing] = useState(false);
  const [externalSyncRunning, setExternalSyncRunning] = useState(false);
  const [renewals, setRenewals] = useState<RenewalRecord[]>([]);
  const [renewalsLoading, setRenewalsLoading] = useState(true);
  const [renewalList, setRenewalList] = useState<'active' | 'archived'>('active');
  const [renewalWindow, setRenewalWindow] = useState(2);
  const [renewalOverdueDays, setRenewalOverdueDays] = useState(60);
  const [renewalError, setRenewalError] = useState('');
  const [savingRenewalWindow, setSavingRenewalWindow] = useState(false);
  const [updatingRenewalId, setUpdatingRenewalId] = useState('');
  const [toast, setToast] = useState('');
  const [selected, setSelected] = useState<Building | null>(null);
  const [activeBuildingDetail, setActiveBuildingDetail] = useState<BuildingDetail | null>(null);
  const [selectedTab, setSelectedTab] = useState('Edificação');
  const [selectedProcessId, setSelectedProcessId] = useState<string | undefined>();
  const [connectionModal, setConnectionModal] = useState<{ mode: 'new' | 'manage' | 'reauth' | 'reauth-primary'; connection?: FenixConnectionSummary } | null>(null);
  const [connectionRevision, setConnectionRevision] = useState(0);
  const [aiBuilding, setAiBuilding] = useState<Building | null>(null);
  const [aiOpen, setAiOpen] = useState(false);
  const [aiPrompt, setAiPrompt] = useState('');
  const [draftContext, setDraftContext] = useState<{
    currentDraft: any;
    applyPatch: (patch: any) => void;
    isEditor: boolean;
  } | null>(null);
  const activeScreenBuilding = selected || aiBuilding;
  const launchAi = (building: Building | null, prompt = '') => { setAiBuilding(building); setAiPrompt(prompt); setAiOpen(true); };
  const [syncMenu, setSyncMenu] = useState(false);
  const searchInputRef = useRef<HTMLInputElement>(null);
  useEffect(() => { setPage(1); }, [view, searchFilters, buildingSearchQuery, filter, appliedBuildingDateFrom, appliedBuildingDateTo]);
  useEffect(() => {
    if (view !== 'renewals') return;
    let active = true;
    setRenewalsLoading(true);
    api<{ windowMonths: number; overdueLimitDays: number; renewals: RenewalRecord[] }>(`/api/renewals?view=${renewalList}`).then((result) => {
      if (active) { setRenewalWindow(result.windowMonths); setRenewalOverdueDays(result.overdueLimitDays); setRenewals(result.renewals); setRenewalError(''); }
    }).catch((e) => {
      if (active) setRenewalError(e.message);
    }).finally(() => {
      if (active) setRenewalsLoading(false);
    });
    return () => { active = false; };
  }, [view, renewalList]);
  useEffect(() => {
    const handleShortcut = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault(); searchInputRef.current?.focus();
      }
    };
    window.addEventListener('keydown', handleShortcut);
    return () => window.removeEventListener('keydown', handleShortcut);
  }, []);
  if (loading) return (
    <div className="loading-screen fenix-dashboard-loading-screen">
      <div className="fenix-loading-header">
        <WordCarouselLoader
          prefix="Carregando"
          words={["carteira de edificações", "situação no Fênix CBMBA", "notificações e prazos", "protocolos em andamento"]}
        />
      </div>
      <div className="fenix-building-skeletons dashboard-loading-skeletons" aria-label="Carregando carteira de edificações">
        {Array.from({ length: 6 }, (_, index) => (
          <div key={index}><i /><span><b /><small /></span></div>
        ))}
      </div>
    </div>
  );
  if (!data) return <main className="auth-error"><div className="auth-error-icon"><LockKeyhole /></div><h1>Acesso necessário</h1><p>{error || 'Entre com sua conta Fênix para ver as edificações.'}</p><Link className="button button-teal" to="/entrar">Entrar com Fênix <ArrowRight size={16} /></Link></main>;
  const refreshAll = refresh;
  const buildings = data.buildings;
  const activeNav = view === 'buildings' ? 'Edificações' : view === 'requests' ? 'Solicitações' : view === 'surveys' ? 'Vistorias' : view === 'profile' ? 'Perfil' : view === 'register' ? 'Cadastrar no Fênix' : view === 'projects' ? 'Projetos (ACP)' : view === 'sap-migrations' ? 'Migrações SAP' : view === 'remanejamentos' ? 'Remanejamentos' : view === 'analysis' ? 'Em Análise' : view === 'notified' ? 'Notificados' : view === 'stopped' ? 'Parados' : view === 'certificates' ? 'AVCBs e CLCBs' : view === 'renewals' ? 'Renovações' : view === 'sync' ? 'Consultas' : 'Visão geral';
  const viewTitle = view === 'buildings' ? 'Edificações' : view === 'requests' ? 'Solicitações' : view === 'surveys' ? 'Vistorias' : view === 'profile' ? 'Perfil' : view === 'register' ? 'Cadastrar no Fênix' : view === 'projects' ? 'Projetos (ACP)' : view === 'sap-migrations' ? 'Migrações SAP' : view === 'remanejamentos' ? 'Remanejamentos' : view === 'analysis' ? 'Em Análise' : view === 'notified' ? 'Notificados' : view === 'stopped' ? 'Parados' : view === 'certificates' ? 'AVCBs e CLCBs' : view === 'renewals' ? 'Renovações' : view === 'sync' ? 'Consultas' : 'Visão geral';
  const isReadOnlyServiceListView = view === 'sap-migrations' || view === 'remanejamentos' || view === 'surveys';
  const isRequesterProfileView = view === 'profile';
  const viewBuildings = data.buildings;
  const visible = viewBuildings.filter((item) => {
    const matchesText = searchFilters.every((searchFilter) => matchesBuildingSearchFilter(item, searchFilter));
    const matchesLiveQuery = !buildingSearchQuery.trim() || matchesBuildingSearchFilter(item, { id: 'live-query', field: 'all', value: buildingSearchQuery, label: buildingSearchQuery });
    const matchesFilter = filter === 'Todas' || (filter === 'Em análise' && /an[aá]lise/i.test(item.status)) || (filter === 'Aguardando ação' && /pend|exig|document|retific/i.test(item.status)) || (filter === 'Aprovadas' && /aprov|homolog|conclu/i.test(item.status));
    const dateKey = dateKeyInBahia(item.lastUpdated);
    const matchesDate = (!appliedBuildingDateFrom || (dateKey && dateKey >= appliedBuildingDateFrom)) && (!appliedBuildingDateTo || (dateKey && dateKey <= appliedBuildingDateTo));
    return matchesText && matchesLiveQuery && matchesFilter && matchesDate;
  });
  const pageSize = buildingPageSize === 'all' ? Math.max(visible.length, 1) : buildingPageSize;
  const pageCount = Math.max(1, Math.ceil(visible.length / pageSize));
  const pageRows = buildingPageSize === 'all' ? visible : visible.slice((page - 1) * pageSize, page * pageSize);
  const updateInProgress = syncing || externalSyncRunning || data.sync.status === 'running';
  async function syncNow() {
    if (updateInProgress) return;
    setSyncing(true); setSyncMenu(false);
    try { const result = await api<{ partial?: boolean }>('/api/sync/now', { method: 'POST' }); await refresh(); setConnectionRevision((revision) => revision + 1); setToast(result.partial ? 'Atualização parcial. Consulte o estado das contas em Consultas.' : 'Informações sincronizadas.'); }
    catch (e) { setToast(e instanceof Error ? e.message : 'Falha ao sincronizar.'); }
    finally { setSyncing(false); window.setTimeout(() => setToast(''), 4200); }
  }
  const visibleProcessCount = visible.reduce((total, item) => total + item.processCount, 0);
  const buildingExportRows: ExcelCell[][] = visible.map((item) => [item.sourceAccountName || 'Conta principal', item.reference, item.municipality, formatArea(item.area), item.floors, item.protocol, item.processType, item.notifiedBy || '', item.status, item.stage, formatDate(item.lastUpdated), item.processCount]);
  const processMenuFilters = data.processMenuFilters || DEFAULT_PROCESS_MENU_FILTERS;
  const projectProcesses = data.processes.filter((item) => matchesProcessMenuFilter(item, processMenuFilters.projects));
  const requestProcesses = data.processes.filter((item) => /solicitacao|vistoria/i.test(item.type));
  const notifiedProcesses = data.processes.filter((item) => matchesProcessMenuFilter(item, processMenuFilters.notified));
  const stoppedProcesses = data.processes.filter((item) => matchesProcessMenuFilter(item, processMenuFilters.stopped));
  const approvedProcesses = data.processes.filter((item) => /homolog|aprov|certific/i.test(`${item.status} ${item.stage}`));
  const analysisProcesses = data.processes.filter((item) => matchesProcessMenuFilter(item, processMenuFilters.analysis));
  const attentionProcesses = data.processes.filter((item) => /pend|exig|document|retific|notific/i.test(`${item.status} ${item.stage}`));
  const projectApproved = projectProcesses.filter((item) => /homolog|aprov|certific/i.test(`${item.status} ${item.stage}`));
  const analysisByStageDate = analysisProcesses.filter((item) => item.analysisEnteredAt && Number.isFinite(Date.parse(item.analysisEnteredAt))).sort((a, b) => Date.parse(b.analysisEnteredAt!) - Date.parse(a.analysisEnteredAt!));
  const notifiedByStageDate = notifiedProcesses.filter((item) => item.notificationEnteredAt && Number.isFinite(Date.parse(item.notificationEnteredAt))).sort((a, b) => Date.parse(b.notificationEnteredAt!) - Date.parse(a.notificationEnteredAt!));
  const describeProcess = (item: DashboardProcess) => `${item.buildingReference} · ${item.protocol || 'Sem protocolo'} · ${item.type}`;
  const notificationHistoryCount = notifiedProcesses.filter((item) => item.historyAvailable === true && typeof item.notificationCount === 'number').length;
  const notificationAverage = notificationHistoryCount ? `${(notifiedProcesses.reduce((total, item) => total + (item.notificationCount || 0), 0) / notificationHistoryCount).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} por processo` : '—';
  const notificationHistoryCoverage = `${notificationHistoryCount} de ${notifiedProcesses.length} processos com histórico${notificationHistoryCount < notifiedProcesses.length ? ' · média parcial' : ''}`;
  const analysisDays = (item: DashboardProcess) => item.analysisEnteredAt ? Math.max(0, (Date.now() - Date.parse(item.analysisEnteredAt)) / 86_400_000) : null;
  const averageAnalysisDays = (items: DashboardProcess[]) => {
    const durations = items.map(analysisDays).filter((days): days is number => days !== null && Number.isFinite(days));
    if (!durations.length) return { value: '—', coverage: `sem datas válidas no histórico · ${items.length} processos` };
    const average = durations.reduce((sum, days) => sum + days, 0) / durations.length;
    return { value: `${average.toLocaleString('pt-BR', { maximumFractionDigits: 1 })} ${average < 1.05 ? 'dia' : 'dias'}`, coverage: `${durations.length} de ${items.length} processos com histórico` };
  };
  const projectKindOf = (item: DashboardProcess) => (item.projectKind || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleUpperCase('pt-BR').trim();
  const analysisGroups = [
    { label: 'AVCB', matches: (item: DashboardProcess) => /avcb/i.test(item.type) },
    { label: 'CLCB', matches: (item: DashboardProcess) => /clcb/i.test(item.type) },
    { label: 'PT', matches: (item: DashboardProcess) => projectKindOf(item) ? /^PT(?!S)/.test(projectKindOf(item)) : /\bpt\b/i.test(item.type) && !/pts/i.test(item.type) },
    { label: 'PTS', matches: (item: DashboardProcess) => projectKindOf(item) ? /^PTS/.test(projectKindOf(item)) : /pts/i.test(item.type) }
  ].map((group) => ({ label: group.label, ...averageAnalysisDays(analysisProcesses.filter(group.matches)) }));
  const overallAnalysisAverage = averageAnalysisDays(analysisProcesses);
  const certificateProcesses = data.processes.filter((item) => matchesProcessMenuFilter(item, processMenuFilters.certificates));
  const avcbProcesses = certificateProcesses.filter((item) => /avcb/i.test(item.type));
  const clcbProcesses = certificateProcesses.filter((item) => /clcb/i.test(item.type));
  const inProgressCertificates = certificateProcesses.filter((item) => !/homolog|aprov|certific/i.test(`${item.status} ${item.stage}`));
  async function saveRenewalWindow() {
    setSavingRenewalWindow(true); setRenewalError('');
    try {
      await api('/api/settings/renewals', { method: 'PUT', body: JSON.stringify({ windowMonths: renewalWindow }) });
      const result = await api<{ windowMonths: number; overdueLimitDays: number; renewals: RenewalRecord[] }>(`/api/renewals?view=${renewalList}`);
      setRenewalWindow(result.windowMonths); setRenewalOverdueDays(result.overdueLimitDays); setRenewals(result.renewals);
    } catch (e) { setRenewalError(e instanceof Error ? e.message : 'Não foi possível salvar a janela.'); }
    finally { setSavingRenewalWindow(false); }
  }
  async function updateRenewalDisposition(item: RenewalRecord, disposition: 'archived' | 'lost' | 'active') {
    setUpdatingRenewalId(item.id); setRenewalError('');
    try {
      await api(`/api/renewals/${encodeURIComponent(item.id)}/disposition`, { method: 'PUT', body: JSON.stringify({ disposition }) });
      const result = await api<{ windowMonths: number; overdueLimitDays: number; renewals: RenewalRecord[] }>(`/api/renewals?view=${renewalList}`);
      setRenewals(result.renewals);
    } catch (e) { setRenewalError(e instanceof Error ? e.message : 'Não foi possível atualizar a renovação.'); }
    finally { setUpdatingRenewalId(''); }
  }
  const contextualMetrics = view === 'renewals' ? renewalList === 'archived' ? [
    { label: 'Arquivados e perdidos', value: renewals.length, trend: 'itens nesta lista', icon: Archive, tone: 'teal' },
    { label: 'Marcados como perdidos', value: renewals.filter((item) => item.disposition === 'lost').length, trend: 'fora da carteira ativa', icon: UserX, tone: 'amber' },
    { label: 'Arquivados', value: renewals.filter((item) => item.disposition === 'archived').length, trend: 'fora da carteira ativa', icon: Archive, tone: 'violet' },
    { label: 'Prazo perdido', value: renewals.filter((item) => item.severity === 'overdue').length, trend: 'vencidos nesta lista', icon: CircleAlert, tone: 'blue' }
  ] : [
    { label: 'Dentro do prazo', value: renewals.filter((item) => item.severity === 'normal').length, trend: 'situação normal/segura', icon: ShieldCheck, tone: 'teal' },
    { label: 'Prazo próximo', value: renewals.filter((item) => item.severity === 'attention').length, trend: 'atenção', icon: Clock3, tone: 'amber' },
    { label: 'No limite', value: renewals.filter((item) => item.severity === 'urgent').length, trend: 'alerta máximo/urgência', icon: CircleAlert, tone: 'violet' },
    { label: 'Prazo perdido', value: renewals.filter((item) => item.severity === 'overdue').length, trend: `exibindo até ${renewalOverdueDays} dias vencidos`, icon: CalendarClock, tone: 'blue' }
  ] : view === 'projects' ? [
    { label: 'Projetos PT e PTS', value: projectProcesses.length, trend: 'projetos vinculados', icon: ClipboardList, tone: 'teal', filter: 'all' },
    { label: 'Em análise', value: projectProcesses.filter((item) => /an[aá]lise/i.test(`${item.status} ${item.stage}`)).length, trend: 'projetos no Corpo de Bombeiros', icon: Activity, tone: 'blue', filter: 'analysis' },
    { label: 'Notificados', value: projectProcesses.filter((item) => /notific/i.test(`${item.status} ${item.stage}`)).length, trend: 'projetos com notificação', icon: CircleAlert, tone: 'amber', filter: 'notified' },
    { label: 'Homologados', value: projectApproved.length, trend: 'projetos aprovados', icon: BadgeCheck, tone: 'violet', filter: 'approved' }
  ] : view === 'analysis' ? [
    { label: 'Processos em análise', value: analysisProcesses.length, trend: 'total na base sincronizada', icon: Activity, tone: 'blue', filter: 'all' },
    { label: 'Entrada mais recente em análise', value: analysisByStageDate[0] ? formatDate(analysisByStageDate[0].analysisEnteredAt!) : '—', trend: analysisByStageDate[0]?.buildingReference || 'Data indisponível no histórico do Fênix', trendPlain: true, icon: Clock3, tone: 'teal', filter: analysisByStageDate[0] ? `process:${analysisByStageDate[0].id}` : undefined },
    { label: 'Entrada mais antiga em análise', value: analysisByStageDate.at(-1) ? formatDate(analysisByStageDate.at(-1)!.analysisEnteredAt!) : '—', trend: analysisByStageDate.at(-1)?.buildingReference || 'Data indisponível no histórico do Fênix', trendPlain: true, icon: Clock3, tone: 'violet', filter: analysisByStageDate.at(-1) ? `process:${analysisByStageDate.at(-1)!.id}` : undefined },
    { label: 'Tempo médio em análise', value: overallAnalysisAverage.value, trend: overallAnalysisAverage.coverage, icon: Activity, tone: 'amber' }
  ] : view === 'notified' ? [
    { label: 'Notificados totais', value: notifiedProcesses.length, trend: 'processos atualmente notificados', icon: CircleAlert, tone: 'amber', filter: 'all' },
    { label: 'Notificação mais recente', value: notifiedByStageDate[0] ? formatDate(notifiedByStageDate[0].notificationEnteredAt!) : '—', trend: notifiedByStageDate[0]?.buildingReference || 'Data indisponível no histórico do Fênix', trendPlain: true, icon: Clock3, tone: 'blue', filter: notifiedByStageDate[0] ? `process:${notifiedByStageDate[0].id}` : undefined },
    { label: 'Notificação mais antiga', value: notifiedByStageDate.at(-1) ? formatDate(notifiedByStageDate.at(-1)!.notificationEnteredAt!) : '—', trend: notifiedByStageDate.at(-1)?.buildingReference || 'Data indisponível no histórico do Fênix', trendPlain: true, icon: Clock3, tone: 'violet', filter: notifiedByStageDate.at(-1) ? `process:${notifiedByStageDate.at(-1)!.id}` : undefined },
    { label: 'Média de notificações por processo', value: notificationAverage, trend: notificationHistoryCoverage, icon: Activity, tone: 'teal' }
  ] : view === 'stopped' ? [
    { label: 'Processos parados', value: stoppedProcesses.length, trend: 'nas três etapas selecionadas', icon: CirclePause, tone: 'amber', filter: 'all' },
    { label: 'Rascunho de Protocolo', value: stoppedProcesses.filter((item) => /rascunho de protocolo/i.test(`${item.status} ${item.stage}`)).length, trend: 'aguardando protocolo', icon: FileText, tone: 'blue', filter: 'stopped:draft' },
    { label: 'Pendente de Documentação', value: stoppedProcesses.filter((item) => /pendente de documentacao/i.test(`${item.status} ${item.stage}`.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase())).length, trend: 'documentos a providenciar', icon: ClipboardList, tone: 'violet', filter: 'stopped:documentation' },
    { label: 'Pendente de Encaminhamento', value: stoppedProcesses.filter((item) => /pendente de encaminhamento/i.test(`${item.status} ${item.stage}`)).length, trend: 'aguardando encaminhamento', icon: Activity, tone: 'teal', filter: 'stopped:forwarding' }
  ] : view === 'certificates' ? [
    { label: 'Processos totais', value: certificateProcesses.length, trend: 'AVCBs e CLCBs', icon: ShieldCheck, tone: 'blue', filter: 'all' },
    { label: 'AVCBs aprovados', value: avcbProcesses.filter((item) => /homolog|aprov|certific/i.test(`${item.status} ${item.stage}`)).length, trend: `${avcbProcesses.length} processos AVCB`, icon: BadgeCheck, tone: 'teal', filter: 'approved:avcb' },
    { label: 'CLCBs aprovados', value: clcbProcesses.filter((item) => /homolog|aprov|certific/i.test(`${item.status} ${item.stage}`)).length, trend: `${clcbProcesses.length} processos CLCB`, icon: BadgeCheck, tone: 'violet', filter: 'approved:clcb' },
    { label: 'Em andamento', value: inProgressCertificates.length, trend: 'ainda sem aprovação registrada', icon: Activity, tone: 'amber', filter: 'in-progress:certificates' }
  ] : view === 'buildings' ? [
    { label: 'Edificações acompanhadas', value: visible.length, trend: 'edificações neste cadastro', icon: Building2, tone: 'teal', target: 'buildings' },
    { label: 'Com projeto PT ou PTS', value: new Set(projectProcesses.map((item) => item.buildingId)).size, trend: 'edificações distintas', icon: ClipboardList, tone: 'blue', target: 'projects' },
    { label: 'Com solicitação ou vistoria', value: new Set(requestProcesses.map((item) => item.buildingId)).size, trend: 'edificações distintas', icon: FileCheck2, tone: 'violet', target: 'analysis' },
    { label: 'Com pendências ou notificações', value: new Set(attentionProcesses.map((item) => item.buildingId)).size, trend: 'edificações distintas', icon: CircleAlert, tone: 'amber', target: 'notified' }
  ] : view === 'sync' ? [
    { label: 'Última consulta', value: data.sync.lastSync ? 1 : 0, trend: data.sync.lastSync ? formatDate(data.sync.lastSync) : 'ainda não realizada', icon: RefreshCw, tone: 'teal', target: 'sync' },
    { label: 'Consultas registradas', value: data.sync.runs.length, trend: 'execuções recentes', icon: Activity, tone: 'blue', target: 'sync' },
    { label: 'Falhas recentes', value: data.sync.runs.filter((run) => run.status === 'error').length, trend: 'nas últimas consultas', icon: CircleAlert, tone: 'amber', target: 'sync' },
    { label: 'Atualização automática', value: data.sync.intervalMinutes ? data.sync.intervalMinutes : 0, trend: data.sync.intervalMinutes ? 'minutos entre consultas' : 'somente manual', icon: Clock3, tone: 'violet', target: 'sync' }
  ] : [
    { label: 'Edificações acompanhadas', value: data.metrics.buildings, trend: 'edificações cadastradas', icon: Building2, tone: 'teal', target: 'buildings' },
    { label: 'Processos em análise', value: data.metrics.analysis, trend: 'processos do Fênix', icon: ClipboardList, tone: 'blue', target: 'analysis' },
    { label: 'Processos aguardando ação', value: data.metrics.attention, trend: 'processos do Fênix', icon: CircleAlert, tone: 'amber', target: 'notified' },
    { label: 'Processos com vistoria', value: data.metrics.inspections, trend: 'etapas de vistoria', icon: FileCheck2, tone: 'violet', target: 'analysis' }
  ];
  const openBuilding = (building: Building, tab = 'Edificação', processId?: string) => {
    setSelectedTab(tab);
    setSelectedProcessId(processId);
    setSelected(building);
    setAiBuilding(building);
  };
  return <Shell user={data.user} active={view === 'register' ? 'Cadastrar no Fênix' : selected ? 'Edificações' : activeNav} breadcrumbs={view === 'register' ? <><b>Cadastrar no Fênix</b></> : selected ? <><b>Edificações</b><span>/</span><b>{selected.reference}</b></> : undefined} onNavigate={() => { setSelected(null); }} onOpenAi={() => setAiOpen((prev) => !prev)} copilotOpen={aiOpen} onSyncRunningChange={setExternalSyncRunning} onNotification={(notification) => {
    const target = data.buildings.find((item) => item.id === notification.buildingId);
    if (target) openBuilding(target, 'Edificação', notification.processId || undefined);
  }}>
    {view === 'register' ? (
      <div className="page-content register-page">
        <Suspense
          fallback={
            <div className="register-page-view" style={{ minHeight: '60vh', display: 'grid', placeItems: 'center' }}>
              <div className="ai-thinking-pill">
                <LoaderCircle size={22} className="spin text-teal" />
                <span className="text-rainbow-shimmer">Carregando Cadastro Fênix...</span>
              </div>
            </div>
          }
        >
          <ProjectDraftModal
            mode="page"
            open={true}
            onClose={() => navigate('/painel')}
            buildings={buildings}
            copilotOpen={aiOpen}
            onToggleCopilot={() => setAiOpen((prev) => !prev)}
            onDraftContextChange={setDraftContext}
            onProjectSubmitted={() => {
              void refreshAll();
            }}
          />
        </Suspense>
      </div>
    ) : (
      <div className="page-content dashboard-page">
        <div className="page-heading"><div><span className="section-kicker">PAINEL DE ACOMPANHAMENTO</span><h1>{viewTitle}</h1><p>{view === 'overview' ? 'Acompanhe suas edificações e processos de segurança contra incêndio.' : view === 'sync' ? 'Acompanhe quando os dados do Fênix foram atualizados.' : view === 'requests' ? 'Consulte a lista de solicitações vinculada à sua conta do Fênix.' : view === 'surveys' ? 'Consulte as vistorias vinculadas às suas solicitações pessoais no Fênix.' : isRequesterProfileView ? 'Consulte os dados de perfil e a verificação de autenticidade da conta selecionada.' : isReadOnlyServiceListView ? 'Consulte os registros sincronizados das contas Fênix acompanhadas.' : `Consulte ${viewTitle.toLocaleLowerCase('pt-BR')} vinculados às edificações do seu cadastro.`}</p></div><div className="page-heading-actions">{!isReadOnlyServiceListView && !isRequesterProfileView && <button className="button button-teal" type="button" onClick={() => navigate('/painel?view=register')}><Plus size={15} /> Cadastrar no Fênix</button>}{!isRequesterProfileView && <button className="button button-outline sync-button" onClick={() => void syncNow()} disabled={updateInProgress} aria-busy={updateInProgress}><RefreshCw size={15} className={updateInProgress ? 'spin' : ''} /> {updateInProgress ? 'Atualizando' : 'Atualizar agora'}</button>}{!isRequesterProfileView && <button className="icon-button heading-more" onClick={() => setSyncMenu(!syncMenu)} aria-label="Mais opções"><MoreHorizontal size={19} /></button>}{syncMenu && !isRequesterProfileView && <div className="popover"><b>Sincronização automática</b><p>A frequência é definida em Configurações; use 0 para desativar consultas automáticas.</p><span><Clock3 size={13} /> Próxima: {data.sync.intervalMinutes === 0 ? 'desativada; apenas manual' : data.sync.nextSync ? formatDate(data.sync.nextSync) : 'após a primeira consulta'}</span></div>}</div></div>
        {view !== 'requests' && !isReadOnlyServiceListView && !isRequesterProfileView && <section className="metrics-grid">{contextualMetrics.map((metric) => <MetricCard key={metric.label} label={metric.label} value={metric.value} trend={metric.trend} trendPlain={'trendPlain' in metric ? metric.trendPlain : false} icon={metric.icon} tone={metric.tone} onClick={'filter' in metric && metric.filter ? () => navigate(`/painel?view=${view}&filter=${encodeURIComponent(metric.filter!)}`) : undefined} />)}</section>}
        {view === 'analysis' && <section className="average-breakdown"><h2>Tempo médio em análise por tipo</h2><p>Tempo decorrido desde a movimentação mais recente de entrada em análise, conforme o histórico do Fênix.</p><div className="average-breakdown-grid">{analysisGroups.map((group) => <div key={group.label}><b>{group.label}</b><strong>{group.value}</strong><small>{group.coverage}</small></div>)}</div></section>}
        {view !== 'requests' && !isReadOnlyServiceListView && !isRequesterProfileView && <section className="ai-alert-card"><span className="ai-alert-icon"><Sparkles size={19} /></span><div className="ai-alert-copy"><b>Sinalização automática <span className="ai-label">DADOS</span></b><p>{data.metrics.attention ? `Encontramos ${data.metrics.attention} processo${data.metrics.attention > 1 ? 's' : ''} com status que merece${data.metrics.attention > 1 ? 'm' : ''} atenção. Abra uma edificação para entender os dados e próximos passos.` : 'Não há processos com pendências sinalizadas nos dados sincronizados.'}</p><small>Resumo baseado no status recebido do Fênix · {data.sync.lastSync ? `atualizado ${formatDate(data.sync.lastSync)}` : 'aguardando primeira consulta'}</small></div><button className="button button-ghost" onClick={() => launchAi(null, 'Analise a situação geral das edificações e processos acompanhados, destacando as pendências e prioridades de atenção.')}>Perguntar à IA <ArrowRight size={15} /></button></section>}
        {view === 'surveys' ? <RequesterSurveysWorkspace sourceAccounts={data.sourceAccounts || []} /> : view === 'profile' ? <RequesterProfileWorkspace sourceAccounts={data.sourceAccounts || []} /> : view === 'sap-migrations' ? <FenixServiceListWorkspace kind="sap-migrations" processes={data.processes} buildings={data.buildings} onOpen={openBuilding} /> : view === 'remanejamentos' ? <FenixServiceListWorkspace kind="remanejamentos" processes={data.processes} buildings={data.buildings} onOpen={openBuilding} /> : view === 'requests' ? <RequestsWorkspace buildings={data.buildings} sourceAccounts={data.sourceAccounts || []} lastSync={data.sync.lastSync} onOpen={openBuilding} onManageBuildings={() => navigate('/painel?view=sync')} /> : view === 'renewals' ? <RenewalsWorkspace sourceAccounts={data.sourceAccounts || []} records={renewals} loading={renewalsLoading} list={renewalList} onListChange={(list) => { setRenewalList(list); setRenewals([]); }} windowMonths={renewalWindow} onWindowChange={setRenewalWindow} onSaveWindow={() => void saveRenewalWindow()} savingWindow={savingRenewalWindow} error={renewalError} updatingId={updatingRenewalId} onDisposition={(item, disposition) => void updateRenewalDisposition(item, disposition)} onOpen={(buildingId, processId) => { const building = data.buildings.find((candidate) => candidate.id === buildingId); if (building) openBuilding(building, 'Histórico', processId); }} /> : view === 'sync' ? <><FenixConnectionsPanel user={data.user} revision={connectionRevision} onAdd={() => setConnectionModal({ mode: 'new' })} onManage={(connection) => setConnectionModal({ mode: 'manage', connection })} onReauthenticate={(connection) => setConnectionModal({ mode: 'reauth', connection })} onChanged={async () => { await refresh(); }} /><section className="sync-view-card"><div className="sync-view-icon"><Cloud size={20} /></div><div className="sync-view-copy"><span className="section-kicker">CONEXÃO PRINCIPAL</span><h2>Estado da sincronização</h2><p>{data.sync.message || 'As consultas usam a sessão autenticada do Fênix e somente leitura.'}</p><small>Última sincronização concluída: {data.sync.lastSync ? formatDate(data.sync.lastSync) : 'ainda não realizada'}</small></div><div className={`sync-view-status ${data.sync.status === 'error' ? 'sync-failed' : ''}`}><i />{data.sync.status === 'error' ? 'Última consulta falhou' : 'Conectado'}</div><button className="button button-outline" onClick={() => void syncNow()} disabled={updateInProgress} aria-busy={updateInProgress}><RefreshCw size={15} className={updateInProgress ? 'spin' : ''} /> {updateInProgress ? 'Atualizando' : 'Atualizar tudo'}</button></section><section className="sync-history"><div className="section-title-row"><div><h2>Histórico de consultas</h2><p>Execuções locais da sincronização da conta principal, mais recentes primeiro.</p></div><span className="sync-history-count">{data.sync.runs.length} registros</span></div>{data.sync.runs.length ? data.sync.runs.map((run) => <div className="sync-history-row" key={run.id}><span className={`sync-history-icon ${run.status === 'error' ? 'sync-history-error' : ''}`}><RefreshCw size={16} /></span><span><b>{run.status === 'error' ? 'Consulta com erro' : run.status === 'running' ? 'Consulta em andamento' : 'Consulta concluída'}</b><small>{run.message || 'Sem resumo retornado'}</small></span><time>{formatDate(run.completedAt || run.startedAt)}</time></div>) : <div className="sync-history-empty">Ainda não há execuções registradas.</div>}</section></> : ['projects', 'analysis', 'notified', 'stopped', 'certificates'].includes(view) ? <ProcessWorkspace view={view} processes={data.processes} buildings={data.buildings} sourceAccounts={data.sourceAccounts || []} historyRefreshStatus={data.historyRefresh.status} processMenuFilters={processMenuFilters} searchInputRef={searchInputRef} onOpen={openBuilding} onAsk={(building, prompt) => launchAi(building, prompt)} /> : <section className="building-section">
          <div className="section-title-row"><div><h2>Minhas edificações <span>{viewBuildings.length}</span></h2><p>Processos e situações vinculados às edificações acompanhadas.</p></div><div className="section-actions"><ExcelExportButton filename="fenix-edificacoes" sheetName="Edificações" columns={['Conta Fênix', 'Edificação', 'Município', 'Área total', 'Pavimentos', 'Protocolo', 'Tipo de processo', 'Servidor Responsável', 'Status', 'Etapa atual', 'Última atualização', 'Quantidade de processos']} rows={buildingExportRows} /><button className="text-link" onClick={() => { setSearchFilters([]); setBuildingSearchQuery(''); setFilter('Todas'); }}>Ver todas <ArrowRight size={15} /></button></div></div>
          <div className="table-toolbar building-table-toolbar"><div className="filter-tabs">{['Todas', 'Em análise', 'Aguardando ação', 'Aprovadas'].map((tab) => <button key={tab} className={filter === tab ? 'selected' : ''} onClick={() => setFilter(tab)}>{tab}<span>{tab === 'Todas' ? viewBuildings.length : tab === 'Em análise' ? viewBuildings.filter((x) => /an[aá]lise/i.test(x.status)).length : tab === 'Aguardando ação' ? viewBuildings.filter((x) => /pend|exig|document|retific/i.test(x.status)).length : viewBuildings.filter((x) => /aprov|homolog|conclu/i.test(x.status)).length}</span></button>)}</div><div className="building-filter-row"><BuildingFilterSearch filters={searchFilters} sourceAccounts={data.sourceAccounts || []} inputRef={searchInputRef} query={buildingSearchQuery} onQueryChange={setBuildingSearchQuery} onAdd={(nextFilter) => setSearchFilters((current) => [...current, nextFilter])} onRemove={(id) => setSearchFilters((current) => current.filter((item) => item.id !== id))} /><DateRangePicker from={appliedBuildingDateFrom} to={appliedBuildingDateTo} onApply={(from, to) => { setAppliedBuildingDateFrom(from); setAppliedBuildingDateTo(to); }} label="Última atualização" /></div></div>
          <div className="table-wrap"><table className="building-list-table"><thead><tr><th>EDIFICAÇÃO / REFERÊNCIA</th><th>MUNICÍPIO</th><th>ÁREA (M²)</th><th>PROCESSO / PROTOCOLO</th><th>ETAPA ATUAL</th><th>ÚLTIMA ATUALIZAÇÃO</th><th></th></tr></thead><tbody>{pageRows.map((item) => <tr key={item.id} onClick={() => openBuilding(item)} className="clickable-row"><td><span className="building-cell"><span className="building-thumb"><Building2 size={17} /></span><span className="building-cell-copy"><b>{item.reference}</b><span className="building-details-line"><small className="building-floor-count">{item.floors ? `${item.floors} ${item.floors === 1 ? 'pavimento' : 'pavimentos'}` : 'Edificação cadastrada'}</small><AccountSourceBadge name={item.sourceAccountName} paused={item.sourceAccountPaused} /></span></span></span></td><td><span className="city-cell"><MapPin size={13} />{item.municipality || '—'}</span></td><td>{formatArea(item.area)}</td><td><b className="protocol-text">{item.protocol}</b><small className="table-subtext">{item.processType}</small>{item.notifiedBy && <small className="table-subtext table-notified-by" title={`Servidor Responsável: ${item.notifiedBy}`}>Servidor Responsável: {item.notifiedBy}</small>}</td><td><StatusPill status={item.status} /></td><td><span className="sync-time">{formatDate(item.lastUpdated || (data.historyRefresh.status === "running" ? "Atualizando histórico…" : null))}</span></td><td><div className="row-actions"><button className="ai-row-button" onClick={(event) => { event.stopPropagation(); launchAi(item, 'Explique a situação atual desta edificação com base nos processos sincronizados e indique pendências e próximos passos.'); }} title="Entender situação com IA"><Sparkles size={15} /></button><button className="row-open" onClick={(event) => { event.stopPropagation(); openBuilding(item); }} aria-label="Abrir detalhes"><ArrowRight size={15} /></button></div></td></tr>)}{visible.length === 0 && <tr><td colSpan={7} className="empty-row"><Search size={20} /><b>{view === 'documents' ? 'Nenhum documento listado' : view === 'requests' ? 'Nenhuma solicitação ou vistoria encontrada' : view === 'projects' ? 'Nenhum projeto técnico encontrado' : 'Nenhuma edificação encontrada'}</b><span>{view === 'documents' ? 'O Fênix não retornou metadados de anexos na consulta atual.' : 'Ajuste a busca ou os filtros e tente novamente.'}</span></td></tr>}</tbody></table></div>
          <div className="table-foot"><span>Exibindo <b>{visible.length ? (page - 1) * pageSize + 1 : 0}–{Math.min(page * pageSize, visible.length)}</b> de <b>{visible.length}</b> edificações · {visibleProcessCount} processos nas edificações exibidas</span><div className="table-foot-right"><label className="page-size-select">Por página<select value={buildingPageSize} onChange={(event) => { setBuildingPageSize(event.target.value === 'all' ? 'all' : Number(event.target.value)); setPage(1); }} aria-label="Quantidade de edificações por página"><option value={50}>50</option><option value={75}>75</option><option value={100}>100</option><option value={150}>150</option><option value="all">Todos</option></select></label><span className={`sync-state ${data.sync.status === 'error' ? 'sync-failed' : ''}`}><span className="connection-dot" /> {data.sync.status === 'error' ? 'Falha na consulta' : `Última atualização: ${data.sync.lastSync ? formatDate(data.sync.lastSync) : 'ainda não sincronizado'}`}</span>{pageCount > 1 && <nav className="table-pagination" aria-label="Paginação da lista"><button onClick={() => setPage((current) => Math.max(1, current - 1))} disabled={page <= 1}>Anterior</button><span>{page} / {pageCount}</span><button onClick={() => setPage((current) => Math.min(pageCount, current + 1))} disabled={page >= pageCount}>Próxima</button></nav>}</div></div>
        </section>}
        {view !== 'requests' && !isReadOnlyServiceListView && !isRequesterProfileView && <section className="bottom-insight"><span className="insight-icon"><Sparkles size={19} /></span><div className="insight-copy"><div className="insight-title"><b>Leitura contextual com IA</b><span className="ai-label">SOB DEMANDA</span></div><p>Selecione uma edificação para entender o status, as etapas e as informações disponíveis no Fênix.</p></div><button className="button button-ai-outline" onClick={() => visible[0] && launchAi(visible[0], `Explique a situação atual da edificação ${visible[0].reference}, considerando seus processos, etapas, documentos e próximos passos.`)} disabled={!visible.length}><Sparkles size={14} /> Explicar processo <ArrowRight size={14} /></button></section>}
      </div>
    )}
    {selected && (
      <BuildingDrawer
        key={selected.id}
        building={selected}
        initialTab={selectedTab}
        initialProcessId={selectedProcessId}
        onClose={() => { setSelected(null); setActiveBuildingDetail(null); }}
        onDetailLoaded={(loadedDetail) => setActiveBuildingDetail(loadedDetail)}
        onAsk={(prompt) => launchAi(selected, prompt)}
        demo={data.user.demo}
      />
    )}
    <UnifiedCopilotSidebar
      isOpen={aiOpen}
      onClose={() => setAiOpen(false)}
      building={activeScreenBuilding}
      buildingDetail={activeBuildingDetail}
      currentView={view}
      buildings={data.buildings}
      metrics={data.metrics}
      processes={data.processes}
      initialPrompt={aiPrompt}
      draftContext={draftContext}
      isRegisterView={view === 'register'}
      onNavigateToRegister={async (patch) => {
        if (patch) {
          try {
            const newDraftData = {
              ...INITIAL_EMPTY_DRAFT,
              id: crypto.randomUUID(),
              name: patch.name || 'Projeto IA Fênix',
              ...patch
            };
            await api('/api/drafts', { method: 'POST', body: JSON.stringify(newDraftData) });
          } catch { /* fallback */ }
        }
        navigate('/painel?view=register');
      }}
    />
    {toast && <div className="toast"><CheckCircle2 size={16} /> {toast}</div>}
    {connectionModal && <FenixConnectionModal mode={connectionModal.mode} connection={connectionModal.connection} onClose={() => setConnectionModal(null)} onSaved={(message) => { setToast(message); window.setTimeout(() => setToast(''), 4200); setConnectionRevision((revision) => revision + 1); void refresh(); setConnectionModal(null); }} />}
  </Shell>;
}

function WalkTransferIcon({ size = 15, className }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
      <path d="M16.49 15.5v-1.8H9v-1.4h7.49v-1.8L19.5 13.25 16.49 15.5zM7.51 8.5v1.8H15v1.4H7.51v1.8L4.5 10.75 7.51 8.5zM12 2c1.1 0 2 .9 2 2s-.9 2-2 2-2-.9-2-2 .9-2 2-2zm-2.5 14.5l-1.9-5.9c-.3-.9-.9-1.6-1.8-2l-1.3-.6c-.5-.2-.9.2-.9.7v5.3h2v-3.7l1.3.6 1.4 4.4c.3.9 1.1 1.5 2.1 1.5H15v-2h-3.8c-.8 0-1.4-.4-1.7-1.1z" />
    </svg>
  );
}

function CloudDownloadFilledIcon({ size = 15, className }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
      <path d="M19.35 10.04C18.67 6.59 15.64 4 12 4 9.11 4 6.6 5.64 5.35 8.04 2.34 8.36 0 10.91 0 14c0 3.31 2.69 6 6 6h13c2.76 0 5-2.24 5-5 0-2.64-2.05-4.78-4.65-4.96zM17 13l-5 5-5-5h3V9h4v4h3z" />
    </svg>
  );
}

function FenixActionIcon({ icon, size = 15 }: { icon: FenixProcessAction['icon']; size?: number }) {
  switch (icon) {
    case 'walk_transfer':
      return <WalkTransferIcon size={size} />;
    case 'autorenew':
      return <RefreshCw size={size} />;
    case 'edit':
      return <Pencil size={size} />;
    case 'cloud_wine':
    case 'cloud_green':
      return <CloudDownloadFilledIcon size={size} />;
    case 'cancel':
      return <XCircle size={size} />;
    default:
      return <RefreshCw size={size} />;
  }
}

function deriveFallbackFenixActions(buildingId: string, process?: ProcessDetail): FenixProcessAction[] {
  // The server action list reflects Fênix status/type rules. An empty list is
  // intentional too, so the UI fallback must not reintroduce a blocked action.
  if (Array.isArray(process?.fenixActions)) {
    return process.fenixActions;
  }
  if (!process || !process.id) return [];

  const status = (process.status || '').toLowerCase();
  const stage = (process.stage || '').toLowerCase();
  const type = (process.type || '').toLowerCase();
  const combined = `${status} ${stage} ${type}`;

  const actions: FenixProcessAction[] = [];

  // 1. Vistoria / Revistoria (espelho grosseiro do servidor; ao vivo,
  // homologado-sap nunca gera POST — abre a solicitação existente)
  const isHomologadoSap = /homologado[\s_-]*sap/i.test(combined);
  if (!isHomologadoSap && /vistoria/i.test(combined) && /notific|pend|indefer|exig|reprov/i.test(combined)) {
    actions.push({
      key: 'solicitar_revistoria',
      label: 'Solicitar Revistoria',
      shortLabel: 'Revistoria',
      icon: 'walk_transfer',
      tone: 'wine',
      kind: 'mutation',
      confirmTitle: 'Solicitar Revistoria no Fênix',
      confirmMessage: `Deseja solicitar revistoria para o processo ${process.protocol || ''}? O CBMBA agendará uma nova vistoria da edificação.`
    });
  } else if (!isHomologadoSap && (/vistoria/i.test(combined) || /pronto para vistoria|aguardando vistoria/i.test(combined))) {
    actions.push({
      key: 'solicitar_vistoria',
      label: 'Solicitar Vistoria',
      shortLabel: 'Solicitar Vistoria',
      icon: 'walk_transfer',
      tone: 'wine',
      kind: 'mutation',
      confirmTitle: 'Solicitar Vistoria no Fênix',
      confirmMessage: `Deseja solicitar a vistoria do processo ${process.protocol || ''} no CBMBA?`
    });
  }

  // 2. Reanálise Técnica
  if (/an[aá]lise/i.test(combined) && /notific|pend|exig|retific|corre/i.test(combined)) {
    actions.push({
      key: 'solicitar_reanalise',
      label: 'Solicitar Reanálise',
      shortLabel: 'Reanálise',
      icon: 'autorenew',
      tone: 'wine',
      kind: 'mutation',
      confirmTitle: 'Solicitar Reanálise Técnica no Fênix',
      confirmMessage: `Deseja solicitar reanálise técnica para o processo ${process.protocol || ''}? Certifique-se de que os documentos e correções solicitados foram devidamente anexados.`
    });
  }

  // 3. Renovação / Reavaliação de Renovação
  if (/renova[cç]/i.test(type) || (/vencid|renova/i.test(combined) && /avcb|clcb/i.test(combined))) {
    if (/notific|pend|exig/i.test(combined)) {
      actions.push({
        key: 'reavaliacao_renovacao',
        label: 'Reavaliação de Renovação',
        shortLabel: 'Reavaliação',
        icon: 'autorenew',
        tone: 'wine',
        kind: 'mutation',
        confirmTitle: 'Solicitar Reavaliação de Renovação',
        confirmMessage: `Deseja submeter a reavaliação da renovação para o processo ${process.protocol || ''}?`
      });
    } else {
      actions.push({
        key: 'solicitar_renovacao',
        label: 'Solicitar Renovação',
        shortLabel: 'Renovação',
        icon: 'autorenew',
        tone: 'wine',
        kind: 'mutation',
        confirmTitle: 'Solicitar Renovação no Fênix',
        confirmMessage: `Deseja solicitar a renovação anual do certificado para o processo ${process.protocol || ''}?`
      });
    }
  }

  // 4. Editar Projeto / Rascunho
  if (/projeto t[eé]cnico|\bpts?\b/i.test(type) && !/homolog|aprov|cancel|conclu/i.test(combined)) {
    actions.push({
      key: 'editar_projeto',
      label: 'Preparar rascunho local do projeto',
      shortLabel: 'Rascunho local',
      icon: 'edit',
      tone: 'wine',
      kind: 'edit_draft'
    });
  }

  // 5. Download Notificação
  if (/notific|pend|exig|retific|corre/i.test(combined)) {
    actions.push({
      key: 'baixar_notificacao',
      label: 'Baixar Notificação Oficial',
      shortLabel: 'Notificação',
      icon: 'cloud_wine',
      tone: 'wine',
      kind: 'download',
      downloadUrl: `/api/buildings/${encodeURIComponent(buildingId)}/processes/${encodeURIComponent(process.id)}/notification`
    });
  }

  // 6. Download Certificado
  if (/homolog|aprov|certific|conclu/i.test(combined)) {
    actions.push({
      key: 'baixar_certificado',
      label: 'Baixar Certificado Oficial',
      shortLabel: 'Certificado',
      icon: 'cloud_wine',
      tone: 'wine',
      kind: 'download',
      downloadUrl: `/api/buildings/${encodeURIComponent(buildingId)}/processes/${encodeURIComponent(process.id)}/certificate`
    });
  }

  // 7. Download Protocolo
  if (process.protocol && !/sem protocolo/i.test(process.protocol)) {
    actions.push({
      key: 'baixar_protocolo',
      label: 'Baixar Comprovante de Protocolo',
      shortLabel: 'Protocolo',
      icon: 'cloud_green',
      tone: 'green',
      kind: 'download',
      downloadUrl: `/api/buildings/${encodeURIComponent(buildingId)}/processes/${encodeURIComponent(process.id)}/protocol`
    });
  }

  // 8. Cancelar solicitação (espelho grosseiro; ao vivo só em
  // pendente-de-documentacao/pagamento, com gate de slug/tipo no servidor)
  if (/solicita[cç]/i.test(type) && /pendente/i.test(combined) && !/homolog|aprov|cancel|conclu/i.test(combined)) {
    actions.push({
      key: 'cancelar_solicitacao',
      label: 'Cancelar Solicitação',
      shortLabel: 'Cancelar',
      icon: 'cancel',
      tone: 'danger',
      kind: 'mutation',
      confirmTitle: 'Cancelar Solicitação no Fênix',
      confirmMessage: `Atenção: deseja realmente cancelar a solicitação ${process.protocol || ''}? Esta ação cancelará o pedido no Fênix CBMBA.`
    });
  }

  return actions;
}

function FenixProcessActionsBar({
  buildingId,
  process,
  compact = false,
  onEditDraft,
  onActionSuccess,
  onReconnectFenix
}: {
  buildingId: string;
  process?: ProcessDetail;
  compact?: boolean;
  onEditDraft: (draftId: string) => void;
  onActionSuccess: (message: string) => void;
  onReconnectFenix: () => void;
}) {
  const [loadingActionKey, setLoadingActionKey] = useState<string | null>(null);
  const [confirmingAction, setConfirmingAction] = useState<FenixProcessAction | null>(null);
  const [submittingMutation, setSubmittingMutation] = useState(false);
  const [actionError, setActionError] = useState<{ message: string; is401?: boolean; pending?: boolean } | null>(null);
  const [actionFeedback, setActionFeedback] = useState<{ tone: 'success' | 'error'; message: string; is401?: boolean } | null>(null);

  if (!process) return null;

  const discoveredActions = deriveFallbackFenixActions(buildingId, process);
  const unavailableActionKeys = new Set(['reavaliacao_renovacao', 'solicitar_renovacao', 'cancelar_solicitacao', 'cancelar_processo']);
  const unavailableActions = discoveredActions.filter((action) => unavailableActionKeys.has(action.key));
  const actions = discoveredActions.filter((action) => !unavailableActionKeys.has(action.key));
  if (!actions.length && !unavailableActions.length) return null;

  const handleDownload = async (action: FenixProcessAction) => {
    const url = action.downloadUrl || `/api/buildings/${encodeURIComponent(buildingId)}/processes/${encodeURIComponent(process.id)}/${action.key === 'baixar_notificacao' ? 'notification' : action.key === 'baixar_certificado' ? 'certificate' : 'protocol'}`;
    setLoadingActionKey(action.key);
    setActionFeedback(null);
    try {
      const response = await fetch(url, { credentials: 'same-origin' });
      if (response.status === 401) {
        setActionFeedback({
          tone: 'error',
          message: 'Sessão do Fênix expirada. Reconecte sua conta para baixar o documento oficial.',
          is401: true
        });
        return;
      }
      if (!response.ok) {
        const data = await response.json().catch(() => ({}));
        throw new Error(data.error || `Erro ao baixar documento do Fênix (${response.status})`);
      }
      const file = await response.blob();
      const disposition = response.headers.get('Content-Disposition') || '';
      const encodedFilename = disposition.match(/filename\*=UTF-8''([^;]+)/i)?.[1];
      const plainFilename = disposition.match(/filename="?([^";]+)"?/i)?.[1];
      const fallbackName = `${action.shortLabel.toLowerCase().replace(/\s+/g, '_')}_${process.protocol || 'oficial'}.pdf`;
      const filename = encodedFilename ? decodeURIComponent(encodedFilename) : plainFilename || fallbackName;

      const blobUrl = URL.createObjectURL(file);
      const anchor = document.createElement('a');
      anchor.href = blobUrl;
      anchor.download = filename;
      document.body.append(anchor);
      anchor.click();
      anchor.remove();
      setTimeout(() => URL.revokeObjectURL(blobUrl), 30_000);

      setActionFeedback({
        tone: 'success',
        message: `${action.label} baixado com sucesso.`
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Falha ao baixar o arquivo oficial.';
      const is401 = message.toLowerCase().includes('sessão do fênix expirada') || message.toLowerCase().includes('sessao do fenix expirada') || message.toLowerCase().includes('401');
      setActionFeedback({ tone: 'error', message, is401 });
    } finally {
      setLoadingActionKey(null);
    }
  };

  const handleEditDraft = async (action: FenixProcessAction) => {
    setLoadingActionKey(action.key);
    setActionFeedback(null);
    try {
      const result = await api<{ ok?: boolean; draftId?: string }>(
        `/api/buildings/${encodeURIComponent(buildingId)}/processes/${encodeURIComponent(process.id)}/create-edit-draft`,
        { method: 'POST' }
      );
      if (!result.draftId) {
        throw new Error('Identificador de rascunho de edição não retornado pelo servidor.');
      }
      onEditDraft(result.draftId);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Não foi possível preparar a edição do projeto.';
      const is401 = message.toLowerCase().includes('sessão do fênix expirada') || message.toLowerCase().includes('sessao do fenix expirada') || message.toLowerCase().includes('401');
      setActionFeedback({ tone: 'error', message, is401 });
    } finally {
      setLoadingActionKey(null);
    }
  };

  const handleConfirmMutation = async () => {
    if (!confirmingAction) return;
    setSubmittingMutation(true);
    setActionError(null);
    try {
      const result = await api<{ ok?: boolean; verification?: 'confirmed' | 'pending'; message?: string }>(
        `/api/buildings/${encodeURIComponent(buildingId)}/processes/${encodeURIComponent(process.id)}/fenix-action`,
        {
          method: 'POST',
          body: JSON.stringify({ action: confirmingAction.key, confirmed: true })
        }
      );
      if (result.verification === 'pending') {
        setActionError({
          message: result.message || 'Aguarde a confirmação por leitura no Fênix. Esta tentativa não será reenviada.',
          pending: true
        });
        return;
      }
      if (result.ok !== true || result.verification !== 'confirmed') {
        throw new Error(result.message || 'O Fênix ainda não confirmou o resultado da ação.');
      }
      const successMessage = result.message || `${confirmingAction.label} executado com sucesso no Fênix.`;
      setConfirmingAction(null);
      onActionSuccess(successMessage);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Falha ao executar ação no Fênix.';
      const is401 = message.toLowerCase().includes('sessão do fênix expirada') || message.toLowerCase().includes('sessao do fenix expirada') || message.toLowerCase().includes('401');
      setActionError({ message, is401 });
    } finally {
      setSubmittingMutation(false);
    }
  };

  return (
    <div className={`fenix-process-actions-container ${compact ? 'compact' : ''}`}>
      <div className="fenix-actions-buttons-row">
        {actions.map((act) => {
          const isLoading = loadingActionKey === act.key;
          return (
            <button
              key={act.key}
              type="button"
              className={`fenix-action-btn tone-${act.tone} ${compact ? 'compact' : ''} ${isLoading ? 'is-loading' : ''}`}
              title={act.label}
              aria-label={act.label}
              disabled={loadingActionKey !== null || submittingMutation}
              onClick={() => {
                if (act.kind === 'download') {
                  void handleDownload(act);
                } else if (act.kind === 'edit_draft') {
                  void handleEditDraft(act);
                } else if (act.kind === 'mutation') {
                  setActionError(null);
                  setConfirmingAction(act);
                }
              }}
            >
              {isLoading ? (
                <LoaderCircle size={compact ? 13 : 14} className="spin" />
              ) : (
                <FenixActionIcon icon={act.icon} size={compact ? 13 : 15} />
              )}
              {!compact && (
                <span>{isLoading ? (act.kind === 'edit_draft' ? 'Preparando...' : 'Baixando...') : act.shortLabel}</span>
              )}
            </button>
          );
        })}
      </div>

      {unavailableActions.length > 0 && <div className="fenix-actions-unavailable-note" role="status"><b>Aguardando validação no Fênix:</b> {unavailableActions.map((action) => action.label).join(' · ')}. O Painel habilitará essas ações após confirmar rota, permissão do perfil e leitura posterior do resultado.</div>}

      {actionFeedback && (
        <div className={`fenix-action-feedback-inline ${actionFeedback.tone}`} role="status">
          <div className="fenix-action-feedback-content">
            {actionFeedback.tone === 'success' ? <CheckCircle2 size={13} /> : <CircleAlert size={13} />}
            <span>{actionFeedback.message}</span>
          </div>
          {actionFeedback.is401 && (
            <button
              type="button"
              className="button button-xs button-danger fenix-reconnect-btn"
              onClick={onReconnectFenix}
            >
              <RefreshCw size={11} /> Reconectar
            </button>
          )}
          <button
            type="button"
            className="icon-button fenix-feedback-close"
            onClick={() => setActionFeedback(null)}
            aria-label="Fechar aviso"
          >
            <X size={12} />
          </button>
        </div>
      )}

      {confirmingAction && (
        <div className="fenix-action-confirm-overlay" role="dialog" aria-modal="true">
          <div className="fenix-action-confirm-box">
            <div className="fenix-action-confirm-header">
              <div className={`fenix-action-confirm-icon-badge tone-${confirmingAction.tone}`}>
                <FenixActionIcon icon={confirmingAction.icon} size={20} />
              </div>
              <div>
                <h4>{confirmingAction.confirmTitle || confirmingAction.label}</h4>
                <span className="fenix-confirm-protocol">
                  Protocolo: <strong>{process.protocol || 'Não informado'}</strong>
                </span>
              </div>
            </div>

            <div className="fenix-action-confirm-body">
              <p>{confirmingAction.confirmMessage || `Deseja submeter a solicitação no Fênix CBMBA?`}</p>
              <div className="fenix-confirm-warning-note">
                <ShieldCheck size={14} />
                <span>Esta solicitação altera diretamente o processo no Fênix CBMBA e pode gerar novas exigências ou taxas.</span>
              </div>
              {actionError && (
                  <div className={`fenix-action-error-box ${actionError.pending ? 'pending' : ''}`}>
                  <CircleAlert size={15} />
                  <div>
                    <span>{actionError.message}</span>
                    {actionError.is401 && (
                      <button
                        type="button"
                        className="button button-xs button-danger mt-1"
                        onClick={onReconnectFenix}
                      >
                        <RefreshCw size={12} /> Reconectar conta Fênix
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>

            <div className="fenix-action-confirm-footer">
              <button
                type="button"
                className="button button-outline"
                onClick={() => {
                  if (!submittingMutation) {
                    setConfirmingAction(null);
                    setActionError(null);
                  }
                }}
                disabled={submittingMutation}
              >
                Cancelar
              </button>
              <button
                type="button"
                className={`button ${confirmingAction.tone === 'danger' ? 'button-danger' : confirmingAction.tone === 'wine' ? 'button-fenix-wine' : 'button-teal'}`}
                onClick={() => void handleConfirmMutation()}
                disabled={submittingMutation}
              >
                {submittingMutation ? (
                  <>
                    <LoaderCircle size={15} className="spin" />
                    <span>{actionError?.pending ? 'Consultando o Fênix...' : 'Enviando ao Fênix...'}</span>
                  </>
                ) : (
                  <>
                    <Check size={15} />
                    <span>{actionError?.pending ? 'Consultar resultado no Fênix' : 'Confirmar no Fênix'}</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function BuildingDrawer({ building, initialTab = 'Edificação', initialProcessId, onClose, onAsk, onDetailLoaded, demo }: { building: Building; initialTab?: string; initialProcessId?: string; onClose: () => void; onAsk: (prompt?: string) => void; onDetailLoaded?: (detail: BuildingDetail | null) => void; demo: boolean }) {
  const navigate = useNavigate();
  const [detail, setDetail] = useState<BuildingDetail | null>(null);
  const [error, setError] = useState('');
  const [tab, setTab] = useState(initialTab);
  const [selectedProcessId, setSelectedProcessId] = useState<string | null>(null);
  const [notice, setNotice] = useState('');
  const [historyRefreshing, setHistoryRefreshing] = useState(false);
  const [historyRefreshFeedback, setHistoryRefreshFeedback] = useState<{ message: string; tone: 'success' | 'warning' | 'error' } | null>(null);
  const [downloadingDocumentId, setDownloadingDocumentId] = useState<string | null>(null);
  const [manualDaeIds, setManualDaeIds] = useState<Set<string>>(() => new Set());
  const [documentErrors, setDocumentErrors] = useState<Record<string, string>>({});
  const [aiInsight, setAiInsight] = useState('');
  const [aiInsightLoading, setAiInsightLoading] = useState(false);
  const [aiInsightUnavailable, setAiInsightUnavailable] = useState(false);
  const [aiSourcesOpen, setAiSourcesOpen] = useState(false);
  const [aiInsightSources, setAiInsightSources] = useState<Array<{ protocol: string; type: string; status: string; updatedAt: string; movements: number; documents: string[] }>>([]);
  const [odooMountedForId, setOdooMountedForId] = useState<string | null>(null);

  useEffect(() => {
    if (tab === 'Odoo') {
      setOdooMountedForId(building.id);
    }
  }, [tab, building.id]);

  const reloadDetail = useCallback(async () => {
    try {
      const result = await api<BuildingDetail>(`/api/buildings/${encodeURIComponent(building.id)}`);
      setDetail(result);
      onDetailLoaded?.(result);
      return result;
    } catch {
      // fallback silencioso se a consulta falhar momentaneamente
    }
  }, [building.id, onDetailLoaded]);
  useEffect(() => {
    let active = true;
    setDetail(null); setError(''); setAiInsight(''); setAiInsightSources([]); setAiInsightUnavailable(false);
    setHistoryRefreshFeedback(null);
    api<BuildingDetail>(`/api/buildings/${encodeURIComponent(building.id)}`).then(async (result) => {
      if (!active) return;
      setDetail(result);
      onDetailLoaded?.(result);
      if (demo) return;
      setAiInsightLoading(true);
      try {
        const insight = await api<{ answer: string; sources: typeof aiInsightSources }>('/api/ai/insight', { method: 'POST', body: JSON.stringify({ buildingId: building.id }) });
        if (active) { setAiInsight(insight.answer); setAiInsightSources(insight.sources || []); }
      } catch {
        if (active) setAiInsightUnavailable(true);
      } finally { if (active) setAiInsightLoading(false); }
    }).catch((e) => { if (active) setError(e.message); });
    return () => { active = false; };
  }, [building.id, demo]);
  useEffect(() => {
    const previousBodyOverflow = document.body.style.overflow;
    const previousRootOverflow = document.documentElement.style.overflow;
    document.body.style.overflow = 'hidden';
    document.documentElement.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = previousBodyOverflow;
      document.documentElement.style.overflow = previousRootOverflow;
    };
  }, []);
  useEffect(() => { const closeOnEscape = (event: KeyboardEvent) => { if (event.key === 'Escape' && !document.querySelector('.ai-panel')) onClose(); }; window.addEventListener('keydown', closeOnEscape); return () => window.removeEventListener('keydown', closeOnEscape); }, [onClose]);
  useEffect(() => { setSelectedProcessId(null); }, [tab, building.id]);
  useEffect(() => { if (initialProcessId && detail?.processes.some((process) => process.id === initialProcessId)) setSelectedProcessId(initialProcessId); }, [detail, initialProcessId]);
  const allProcesses = detail?.processes || [];
  const projectProcesses = allProcesses.filter((item) => item.type.startsWith('Projeto técnico') || /\bPTS?\b/i.test(item.type));
  const requestProcesses = allProcesses.filter((item) => item.type.startsWith('Solicitação'));
  const tabProcesses = tab === 'Projetos' ? [...projectProcesses, ...requestProcesses].sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt)) : allProcesses;
  const process = tab === 'Histórico' || tab === 'Documentos' ? undefined : tabProcesses.find((item) => item.id === selectedProcessId) || tabProcesses[0];
  const timelineProcess = process?.timeline.length ? process : process ? allProcesses.find((item) => item.protocol === process.protocol && item.timeline.length > 0) : undefined;
  const displayedTimeline = timelineProcess?.timeline || process?.timeline || [];
  const contextProcess = process || allProcesses.find((item) => item.id === selectedProcessId) || allProcesses[0];
  const documents = allProcesses.flatMap((item) => item.documents);
  const officialDate = (value: string) => new Intl.DateTimeFormat('pt-BR', { dateStyle: 'long', timeZone: 'America/Bahia' }).format(new Date(value));
  const validityHighlights = allProcesses.flatMap((item) => {
    const normalizedType = item.type.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
    const events = item.timeline.filter((event) => event.date && Number.isFinite(Date.parse(event.date)));
    if (/avcb|clcb/.test(normalizedType)) {
      const approvedEvent = events.filter((event) => /homologad|aprovad|certificad/i.test(event.label)).sort((a, b) => Date.parse(b.date!) - Date.parse(a.date!))[0];
      if (!approvedEvent) return [];
      const approvedParts = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Bahia', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date(approvedEvent.date!)).map((part) => [part.type, part.value]));
      const approvedDay = Number(approvedParts.day);
      const renewalDate = new Date(Date.UTC(Number(approvedParts.year) + 1, Number(approvedParts.month) - 1, approvedDay, 15));
      if (renewalDate.getUTCDate() !== approvedDay) renewalDate.setUTCDate(0);
      return [
        { key: `${item.id}-homologation`, label: 'Homologado em', value: officialDate(approvedEvent.date!), detail: item.type },
        { key: `${item.id}-renewal`, label: 'Renovação em', value: officialDate(renewalDate.toISOString()), detail: item.type }
      ];
    }
    if (/\bacp\b/i.test(item.type)) {
      const expiry = events.filter((event) => /valid[oa] ate|vencimento|data de validade/i.test(event.label.normalize('NFD').replace(/[\u0300-\u036f]/g, ''))).sort((a, b) => Date.parse(b.date!) - Date.parse(a.date!))[0];
      if (expiry) return [{ key: item.id, label: 'Válido até', value: officialDate(expiry.date!), detail: 'Data informada pelo Fênix' }];
    }
    return [];
  });
  if (detail?.building.validUntil && allProcesses.some((item) => /\bacp\b/i.test(item.type)) && !validityHighlights.some((item) => item.label === 'Válido até')) {
    const parsedValidity = Date.parse(detail.building.validUntil);
    validityHighlights.push({ key: 'building-acp-validity', label: 'Válido até', value: Number.isFinite(parsedValidity) ? officialDate(new Date(parsedValidity).toISOString()) : detail.building.validUntil, detail: 'Data informada pelo Fênix' });
  }
  const needsAttention = /pend|exig|notific|retific|devolv/i.test(`${contextProcess?.status || ''} ${contextProcess?.stage || ''}`);
  const approved = /aprov|homolog|conclu|certific/i.test(`${contextProcess?.status || ''} ${contextProcess?.stage || ''}`);
  const nextCheckText = needsAttention ? 'Abra a notificação no Fênix e confira o que foi solicitado; o painel não recebeu o conteúdo integral da exigência.' : approved ? 'Confira no Fênix a emissão e os dados do certificado oficial vinculado ao processo.' : documents.length ? 'Acompanhe a próxima atualização no Fênix e confira os documentos vinculados.' : 'Consulte o Fênix para localizar movimentações ou documentos associados.';
  const timelineMilestones = (items: ProcessDetail['timeline']) => {
    if (items.length <= 6) return items;
    const patterns = [/protocol|cadastr|rascunho|pagamento/i, /an[aá]lise/i, /notific|pend|valid|comunica|devol|retific|document|corre[cç]/i, /vistoria/i, /homolog|aprov|certific/i];
    const selected = patterns.map((pattern) => items.reduce((found, item, index) => pattern.test(item.label) ? index : found, -1)).filter((index) => index >= 0);
    const latest = items.length - 1;
    if (!selected.includes(latest)) selected.push(latest);
    return [...new Set(selected)].sort((a, b) => a - b).map((index) => items[index]);
  };
  async function downloadOfficialDocument(doc: DocumentItem) {
    if (!doc.processId || !doc.available) return;
    setDownloadingDocumentId(doc.id); setNotice(''); setDocumentErrors((current) => { const next = { ...current }; delete next[doc.id]; return next; });
    try {
      if (doc.kind === 'dae' && doc.daeId) {
        const pendingTab = window.open('about:blank', '_blank');
        if (pendingTab) pendingTab.opener = null;
        const result = await api<{ url: string }>(`/api/buildings/${encodeURIComponent(building.id)}/processes/${encodeURIComponent(doc.processId)}/daes/${encodeURIComponent(doc.daeId)}/open`);
        if (!/^https:\/\/servicos\.sefaz\.ba\.gov\.br\//i.test(result.url)) { pendingTab?.close(); throw new Error('O Fênix não retornou um endereço válido da SEFAZ-BA.'); }
        if (pendingTab) pendingTab.location.href = result.url;
        else window.location.assign(result.url);
        setNotice('DAE aberto no portal oficial da SEFAZ-BA.');
        return;
      }
      const endpoint = doc.kind === 'dae' && doc.daeId
        ? `/api/buildings/${encodeURIComponent(building.id)}/processes/${encodeURIComponent(doc.processId)}/daes/${encodeURIComponent(doc.daeId)}/download`
        : `/api/buildings/${encodeURIComponent(building.id)}/processes/${encodeURIComponent(doc.processId)}/${doc.kind === 'notification' ? 'notification' : doc.kind === 'protocol' ? 'protocol' : 'certificate'}`;
      const response = await fetch(endpoint, { credentials: 'same-origin' });
      if (!response.ok) {
        const data = await response.json().catch(() => ({}));
        if (response.status === 409 && doc.kind === 'dae') setManualDaeIds((current) => new Set(current).add(doc.id));
        throw new Error(data.error || 'Não foi possível baixar o documento oficial.');
      }
      const file = await response.blob();
      if (file.type !== 'application/pdf') throw new Error('O Fênix não retornou um arquivo PDF válido.');
      const disposition = response.headers.get('Content-Disposition') || '';
      const encodedFilename = disposition.match(/filename\*=UTF-8''([^;]+)/i)?.[1];
      const plainFilename = disposition.match(/filename="?([^";]+)"?/i)?.[1];
      const filename = encodedFilename ? decodeURIComponent(encodedFilename) : plainFilename || doc.name;
      const url = URL.createObjectURL(file); const anchor = document.createElement('a');
      anchor.href = url; anchor.download = filename; document.body.append(anchor); anchor.click(); anchor.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
      setNotice(`${doc.kind === 'dae' ? 'DAE' : doc.kind === 'protocol' ? 'Comprovante de protocolo' : doc.kind === 'notification' ? 'Notificação' : 'Certificado'} oficial baixado do Fênix.`);
    } catch (error) { const message = error instanceof Error ? error.message : 'Falha ao baixar o documento oficial.'; setDocumentErrors((current) => ({ ...current, [doc.id]: message })); }
    finally { setDownloadingDocumentId(null); }
  }
  async function refreshBuildingHistory() {
    if (demo || historyRefreshing) return;
    setHistoryRefreshing(true);
    setHistoryRefreshFeedback(null);
    try {
      const result = await api<{ total: number; refreshed: number; failed: number; histories: Array<{ processId: string; timeline: ProcessDetail['timeline'] }> }>(
        `/api/buildings/${encodeURIComponent(building.id)}/history/refresh`,
        { method: 'POST' }
      );
      const timelines = new Map(result.histories.map((item) => [item.processId, item.timeline]));
      setDetail((current) => current ? {
        ...current,
        processes: current.processes.map((item) => timelines.has(item.id) ? { ...item, timeline: timelines.get(item.id)! } : item)
      } : current);
      setHistoryRefreshFeedback({
        message: result.failed
          ? `${result.refreshed} histórico(s) atualizado(s); ${result.failed} não puderam ser consultados.`
          : result.refreshed
            ? `Histórico atualizado para ${result.refreshed} processo(s) desta edificação.`
            : 'Esta edificação não tem processos técnicos com histórico atualizável.',
        tone: result.failed ? (result.refreshed ? 'warning' : 'error') : 'success'
      });
    } catch (refreshError) {
      setHistoryRefreshFeedback({ message: refreshError instanceof Error ? refreshError.message : 'Não foi possível atualizar o histórico agora.', tone: 'error' });
    } finally {
      setHistoryRefreshing(false);
    }
  }
  const documentsPanel = <div className="documents-block"><div className="timeline-title"><div><h4>Documentos anexados <span className="doc-count">{documents.length}</span></h4><small>O estado e a origem são informados por arquivo; documentos oficiais são consultados no Fênix.</small></div><button className="button button-ai-min" onClick={() => onAsk(`Analise os documentos vinculados à edificação ${building.reference}. Identifique quais constam nos dados, o que cada um indica e o que ainda precisa ser conferido no Fênix.`)}><Sparkles size={13} /> Analisar documentos</button></div>{documents.length ? <div className="document-list">{documents.map((doc) => {
    const errorMessage = documentErrors[doc.id] || doc.availabilityMessage;
    const manualDae = manualDaeIds.has(doc.id) || doc.availabilityMessage?.startsWith('A emissão deste DAE exige') === true;
    const retryMetadata = doc.status === 'metadata_error';
    const isSessionExpired = errorMessage?.toLowerCase().includes('sessão do fênix expirada') || errorMessage?.toLowerCase().includes('sessao do fenix expirada');
    const stateLabel = doc.kind === 'dae' && doc.available ? 'Abrir na SEFAZ-BA' : doc.status === 'demo' ? 'Arquivo ilustrativo' : errorMessage ? 'Indisponível' : doc.available ? 'Disponível' : 'Sem download';
    return <div className="document-row" key={doc.id}><span className="pdf-icon">PDF</span><span className="doc-info"><b>{doc.name}</b><small>{doc.source === 'fenix' ? `${doc.type} · Documento oficial` : `${doc.type} · ${formatDate(doc.date)}`}</small>{errorMessage && <small className="document-error-text">{errorMessage}</small>}</span><span className={`document-state ${errorMessage || !doc.available ? 'document-state-warning' : 'document-state-ready'}`}>{stateLabel}</span>{retryMetadata ? (isSessionExpired ? <button className="button button-ghost document-retry document-reconnect" onClick={() => { navigate('/configuracoes?secao=contas-fenix#settings-fenix-primary'); onClose(); }} title="Reconectar conta Fênix em Configurações"><RefreshCw size={13} style={{ marginRight: 4 }} /> Reconectar</button> : <button className="button button-ghost document-retry" onClick={async () => { setDownloadingDocumentId(doc.id); try { const result = await api<BuildingDetail>(`/api/buildings/${encodeURIComponent(building.id)}`); setDetail(result); setDocumentErrors((current) => { const next = { ...current }; delete next[doc.id]; return next; }); } catch (error) { setDocumentErrors((current) => ({ ...current, [doc.id]: error instanceof Error ? error.message : 'Falha ao consultar o Fênix.' })); } finally { setDownloadingDocumentId(null); } }}>{downloadingDocumentId === doc.id ? 'Consultando…' : 'Tentar novamente'}</button>) : doc.source === 'fenix' ? <button className="icon-button doc-download" title={manualDae && doc.kind !== 'dae' ? 'A emissão do DAE exige uma etapa manual no portal da SEFAZ-BA' : !doc.available ? (errorMessage || 'Documento não disponível no Fênix.') : doc.kind === 'dae' ? 'Abrir DAE no portal SEFAZ-BA' : `Baixar ${doc.kind === 'protocol' ? 'comprovante de protocolo' : doc.kind === 'notification' ? 'notificação' : 'certificado'} oficial do Fênix`} aria-label={`${doc.kind === 'dae' ? 'Abrir' : 'Baixar'} ${doc.name}`} disabled={downloadingDocumentId === doc.id || (manualDae && doc.kind !== 'dae') || !doc.available} onClick={() => void downloadOfficialDocument(doc)}>{downloadingDocumentId === doc.id ? <LoaderCircle className="spin" size={16} /> : <ArrowDownToLine size={16} />}</button> : demo ? <button className="icon-button doc-download" title="Arquivo ilustrativo; clique para ver o aviso" onClick={() => setNotice('Demonstração: este registro ilustra a lista de anexos e não contém um arquivo oficial.')}><ArrowDownToLine size={16} /></button> : <button className="icon-button doc-download" title="O Fênix não forneceu um endereço de download validado para este anexo." disabled><ArrowDownToLine size={16} /></button>}</div>;
  })}</div> : <div className="documents-empty"><FileText size={17} /> O Fênix não retornou documentos ou certificados disponíveis para esta edificação.</div>}{notice && <div className="document-notice" role="status"><CircleAlert size={13} /> {notice}</div>}{!demo && documents.some((doc) => doc.source === 'fenix') && <small className="source-limit">Documentos de retificação podem não ser autorizados pela sessão Fênix. O DAE pode exigir emissão manual na SEFAZ-BA.</small>}</div>;
  const updatableHistoryCount = allProcesses.filter((item) => item.id.startsWith('technicalproject:')).length;
  const isHistoryUpdating = historyRefreshing || (detail as { historyRefresh?: { status?: string } } | null)?.historyRefresh?.status === 'running' || (detail as { historyRefresh?: { status?: string } } | null)?.historyRefresh?.status === 'queued';
  const historyPanel = <div className="history-list"><div className="timeline-title"><div><h4>Movimentações do processo</h4><small>Histórico oficial de status retornado pelo Fênix.</small></div><div className="history-actions"><button className="button button-outline history-refresh-button" onClick={() => void refreshBuildingHistory()} disabled={demo || historyRefreshing || updatableHistoryCount === 0} title={demo ? 'Disponível em contas conectadas ao Fênix.' : updatableHistoryCount === 0 ? 'Esta edificação não tem processos técnicos com histórico atualizável.' : 'Atualiza somente os processos técnicos desta edificação.'}><RefreshCw className={historyRefreshing ? 'spin' : ''} size={14} /> {historyRefreshing ? 'Atualizando…' : 'Atualizar histórico'}</button><button className="button button-ai-min" onClick={() => onAsk(`Resuma em ordem cronológica o histórico dos processos da edificação ${building.reference}. Explique as mudanças relevantes, a situação atual e o próximo passo que os dados permitem inferir.`)}><Sparkles size={13} /> Resumir histórico</button></div></div>
    {isHistoryUpdating && (
      <div className="history-refresh-live-strip">
        <WordCarouselLoader
          size="sm"
          prefix="Consultando no Fênix"
          words={["movimentações do processo", "eventos de vistoria", "despachos e análises", "linha do tempo oficial"]}
        />
      </div>
    )}
    {historyRefreshFeedback && <div className={`history-refresh-feedback ${historyRefreshFeedback.tone}`} role="status">{historyRefreshFeedback.message}</div>}{allProcesses.length ? allProcesses.map((item) => <section className="history-process" key={item.id}><div className="history-process-title"><span className="history-entry-icon"><ClipboardList size={15} /></span><div><b>{item.type} · {item.protocol || 'Protocolo não informado'}</b><small>{item.timeline.length ? `${item.timeline.length} movimentações` : item.stage || item.status}</small></div><StatusPill status={item.status} /></div>{item.timeline.length ? <div className="history-event-list">{item.timeline.map((event, index) => <div className="history-event" key={`${event.label}-${event.date}-${index}`}><span className={`history-event-dot ${event.current ? 'current' : event.done ? 'done' : ''}`} /><span><b>{event.label}</b><small>{event.date ? formatDate(event.date) : 'Data não informada'}</small></span></div>)}</div> : isHistoryUpdating ? <div className="history-timeline-skeleton">{Array.from({ length: 3 }, (_, index) => <div key={index} className="history-skeleton-event"><SkeletonBlock width={10} height={10} borderRadius="50%" style={{ marginTop: 2 }} /><div style={{ flex: 1 }}><SkeletonBlock width={`${60 + (index % 2) * 20}%`} height={12} style={{ marginBottom: 4 }} /><SkeletonBlock width="40%" height={9} /></div></div>)}</div> : <div className="timeline-empty">O Fênix não retornou movimentações detalhadas para este processo.</div>}</section>) : <div className="timeline-empty">Não há processos vinculados para compor o histórico.</div>}</div>;
  const relatedProcesses = (items: ProcessDetail[]) => items.length > 1 && (
    <div className="related-process-list">
      <div className="timeline-title">
        <h4>Processos nesta edificação <span className="doc-count">{items.length}</span></h4>
      </div>
      <div className="related-process-grid">
        {items.map((item) => (
          <div className={`related-process-card ${process?.id === item.id ? 'selected' : ''}`} key={item.id}>
            <div className="related-process-card-header" onClick={() => setSelectedProcessId(item.id)} role="button" tabIndex={0}>
              <div>
                <b>{item.protocol || 'Protocolo não informado'}</b>
                <small>{item.type} · {formatDate(item.updatedAt)}</small>
              </div>
              <StatusPill status={item.status} />
            </div>
            <div className="related-process-actions-row">
              <FenixProcessActionsBar
                compact
                buildingId={building.id}
                process={item}
                onEditDraft={(draftId) => {
                  onClose();
                  navigate(`/painel?view=register&draftId=${encodeURIComponent(draftId)}`);
                }}
                onActionSuccess={(msg) => {
                  setNotice(msg);
                  void reloadDetail();
                }}
                onReconnectFenix={() => {
                  onClose();
                  navigate('/painel?view=settings&section=contas-fenix#settings-fenix-primary');
                }}
              />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
  const isOdooTab = tab === 'Odoo';
  const shouldKeepOdooMounted = odooMountedForId === building.id;

  return <div className="drawer-backdrop"><section className="building-drawer" aria-label={`Detalhes de ${building.reference}`}>
    <header className="drawer-header"><div><span className="section-kicker">FICHA DA EDIFICAÇÃO</span><h2>Detalhes da edificação</h2></div><button className="icon-button" onClick={onClose} aria-label="Fechar"><X size={19} /></button></header>
    <div className="drawer-scroll"><div className="building-profile"><span className="profile-building"><Building2 size={27} /></span><div className="profile-main"><div><h3>{building.reference}</h3><span className="reference-code">REF-{building.id.slice(-5).toUpperCase()} · {contextProcess?.protocol || (detail ? 'Processo não vinculado' : 'Carregando processo...')}</span><AccountSourceBadge name={building.sourceAccountName} paused={building.sourceAccountPaused} /></div><StatusPill status={building.status} />{validityHighlights.length > 0 && <div className="profile-validity">{validityHighlights.map((item) => <div key={item.key}><b>{item.label}</b><strong>{item.value}</strong><small>{item.detail}</small></div>)}</div>}</div><div className="profile-meta"><span><MapPin size={14} /> {detail?.building.address || building.address || building.municipality}</span><span><Building2 size={14} /> {detail?.building.municipality || building.municipality}</span></div>{detail ? <div className="building-facts" aria-label="Características da edificação">{[
      detail.building.use ? { label: 'Uso / ocupação', value: detail.building.use } : null,
      (detail.building.totalArea ?? detail.building.area) ? { label: 'Área total', value: formatArea(detail.building.totalArea ?? detail.building.area) } : null,
      detail.building.buildingArea ? { label: 'Área construída', value: formatArea(detail.building.buildingArea) } : null,
      detail.building.areaToBeBuilt ? { label: 'Área a construir', value: formatArea(detail.building.areaToBeBuilt) } : null,
      (detail.building.floors ?? building.floors) ? { label: 'Pavimentos', value: String(detail.building.floors ?? building.floors) } : null,
      detail.building.height ? { label: 'Altura', value: detail.building.height } : null,
    ].filter((fact): fact is { label: string; value: string } => Boolean(fact)).map((fact) => <div className="building-fact" key={fact.label}><small>{fact.label}</small><b>{fact.value}</b></div>)}{detail.building.technicalFacts?.map((fact) => <div className="building-fact" key={`technical-${fact.label}`}><small>{fact.label}</small><b>{fact.value}</b></div>)}</div> : <div className="building-facts building-facts-skeleton" aria-label="Carregando características da edificação">{Array.from({ length: 8 }, (_, i) => <div className="building-fact skeleton-fact" key={i}><SkeletonBlock width="45%" height={10} style={{ marginBottom: 4 }} /><SkeletonBlock width="75%" height={14} /></div>)}</div>}</div>
      <nav className="drawer-tabs">{['Edificação', 'Projetos', 'Odoo', 'Documentos', 'Histórico'].map((name) => <button key={name} onClick={() => setTab(name)} className={tab === name ? 'selected' : ''}>{name}</button>)}</nav>
      {error ? <div className="drawer-error"><CircleAlert size={17} />{error}</div> : !detail ? (
        <div className="building-drawer-loading-view">
          <div className="building-drawer-loader-card">
            <WordCarouselLoader
              prefix="Consultando no Fênix"
              words={["cadastro da edificação", "protocolos e vistorias", "taxas DAE na SEFAZ-BA", "certificados e notificações", "histórico de tramitação"]}
              subtitle="Sincronizando informações oficiais desta edificação..."
            />
          </div>
          <BuildingDrawerSkeleton />
        </div>
      ) : <>
        <div className={`detail-content-grid ${tab === 'Odoo' ? 'odoo-active' : ''}`}><div className="detail-primary">
           {shouldKeepOdooMounted && (
             <div style={{ display: isOdooTab ? 'block' : 'none' }}>
               <Suspense fallback={<div className="detail-loading"><WordCarouselLoader size="md" prefix="Consultando no Odoo" words={["vínculo do projeto", "etapas e tarefas da obra", "conversas do Chatter", "anexos e documentos"]} subtitle="Aguardando resposta em tempo real do servidor Odoo..." /></div>}>
                 <OdooIntegration buildingId={building.id} documents={documents} demo={demo} />
               </Suspense>
             </div>
           )}
           {!isOdooTab && (tab === 'Documentos' ? <>{documentsPanel}<Suspense fallback={<div className="detail-loading"><LoaderCircle size={16} className="spin" /> Carregando documentos do Painel…</div>}><BuildingUploadDocuments buildingId={building.id} processes={allProcesses} demo={demo} /></Suspense></> : tab === 'Histórico' ? historyPanel : <>
             <div className="detail-section-heading"><div><span className="section-kicker">SITUAÇÃO DO PROCESSO</span><h3>{tab === 'Edificação' ? 'Andamento atual' : tab}</h3></div>{process && <StatusPill status={process.status} />}</div>
             {process ? <>
               <div className="current-status-card fenix-status-card">
                 <div className="status-card-header-row">
                   <div className="status-card-main">
                     <span className={`status-dot-large ${statusTone(process.status)}`}>
                       {statusTone(process.status) === 'green' ? <CheckCircle2 size={17} /> : statusTone(process.status) === 'amber' || statusTone(process.status) === 'red' ? <CircleAlert size={17} /> : <Clock3 size={17} />}
                     </span>
                     <div>
                       <small>ETAPA ATUAL</small>
                       <b>{process.stage || process.status}</b>
                       <span>Protocolo {process.protocol || 'não informado'} · {process.type}</span>
                       {process.notifiedBy && <span className="detail-notified-by"><b>Servidor Responsável:</b> {process.notifiedBy}</span>}
                     </div>
                   </div>
                   <button className="button button-ai-soft" onClick={() => onAsk(`Explique em linguagem simples a situação atual do protocolo ${process.protocol || 'desta edificação'}, que está na etapa “${process.stage || process.status}”. Informe o que os dados confirmam, as pendências e o próximo passo a verificar no Fênix.`)}>
                     <Sparkles size={15} /> Explicar situação
                   </button>
                 </div>

                 <div className="fenix-quick-actions-strip">
                   <div className="fenix-actions-header">
                     <span className="fenix-actions-title">
                       <Flame size={13} className="text-flame-icon" /> Ações rápidas no Fênix
                     </span>
                   </div>
                   <FenixProcessActionsBar
                     buildingId={building.id}
                     process={process}
                     onEditDraft={(draftId) => {
                       onClose();
                       navigate(`/painel?view=register&draftId=${encodeURIComponent(draftId)}`);
                     }}
                     onActionSuccess={(msg) => {
                       setNotice(msg);
                       void reloadDetail();
                     }}
                     onReconnectFenix={() => {
                       onClose();
                       navigate('/painel?view=settings&section=contas-fenix#settings-fenix-primary');
                     }}
                   />
                 </div>
               </div>
               <div className="timeline-block"><div className="timeline-title"><div><h4>Linha do tempo</h4>{displayedTimeline.length > 6 && <small>{displayedTimeline.length} movimentações · marcos principais{timelineProcess?.id !== process.id ? ` · projeto vinculado ${timelineProcess?.protocol || ''}` : ''}</small>}</div><button className="button button-ai-min" onClick={() => onAsk(`Resuma o histórico do protocolo ${process.protocol || 'selecionado'} em ordem cronológica, explicando o que aconteceu em cada etapa e como chegou à situação atual.`)}><Sparkles size={13} /> Resumir histórico</button></div>{displayedTimeline.length ? <div className="timeline">{timelineMilestones(displayedTimeline).map((item, index) => <div className={`timeline-step ${item.done ? 'done' : ''} ${item.current ? 'current' : ''}`} key={`${item.label}-${item.date}-${index}`}><span className="timeline-node">{item.done ? <Check size={11} /> : index + 1}</span><span className="timeline-label"><b>{item.label}</b><small>{item.date ? formatDate(item.date) : item.pending ? 'Aguardando etapa anterior' : 'Data não informada'}</small></span></div>)}</div> : <div className="timeline-empty">O Fênix não retornou movimentações detalhadas nesta consulta.</div>}</div>
               {tab !== 'Edificação' && relatedProcesses(tabProcesses)}
             </> : <div className="no-process-card"><FileCheck2 size={20} /><b>{tab === 'Projetos' ? 'Nenhum projeto, solicitação ou vistoria vinculado' : 'Nenhum processo vinculado'}</b><span>Não encontramos registros desta categoria para a edificação na sincronização atual.</span></div>}
             {tab === 'Edificação' && documentsPanel}
           </>)}
        </div><aside className="detail-ai-aside"><div className="ai-aside-head"><span className="ai-icon"><Sparkles size={16} /></span><div><b>Assistente de IA</b><small>{aiInsightLoading ? 'Analisando dados do processo...' : 'Leitura contextual · fontes do Fênix'}</small></div><span className="ai-live-dot" /></div><div className="ai-answer-card"><span className="ai-answer-label"><Sparkles size={12} /> {aiInsight ? 'LEITURA DA IA' : 'LEITURA INICIAL DOS DADOS'}</span>{aiInsightLoading ? <div className="ai-insight-loading-card"><WordCarouselLoader size="sm" prefix="Analisando" words={["situação do processo", "histórico de vistorias", "documentos e prazos", "próximos passos"]} /><div className="ai-skeleton-lines"><SkeletonBlock height={12} width="100%" /><SkeletonBlock height={12} width="92%" /><SkeletonBlock height={12} width="70%" /></div></div> : <p>{aiInsight || (contextProcess ? `O processo está na etapa “${contextProcess.stage || contextProcess.status}”. ${contextProcess.status.toLowerCase().includes('document') || contextProcess.status.toLowerCase().includes('exig') ? 'Os dados indicam uma pendência documental ou exigência. Consulte a notificação original no Fênix para identificar o que foi solicitado.' : 'A etapa mais recente foi registrada em ' + formatDate(contextProcess.updatedAt) + '. Consulte o Fênix para confirmar se houve nova movimentação.'}` : 'Não há dados de processo suficientes para explicar a situação desta edificação.')}</p>}<small>{aiInsight ? 'Gerada com OpenAI a partir dos dados selecionados · confira as fontes abaixo' : aiInsightUnavailable ? 'IA indisponível ou não configurada · leitura baseada no último status sincronizado' : 'Leitura dos dados sincronizados · confirme a informação no Fênix'}</small></div>{aiInsightSources.length > 0 && <details className="ai-citations ai-insight-sources" open={aiSourcesOpen} onToggle={(event) => { const isOpen = event.currentTarget.open; setAiSourcesOpen(isOpen); }}><summary>FONTES CONSULTADAS <span>· {aiInsightSources.length}</span></summary>{aiInsightSources.map((source, index) => <div key={`${source.protocol}-${source.type}-${index}`}><b>{source.protocol || 'Processo vinculado'} · {source.type}</b><span>{source.status} · {source.movements} movimentações{source.documents.length ? ` · ${source.documents.join(" · ")}` : ""} · {formatDate(source.updatedAt)}</span></div>)}</details>}<div className="next-check"><b><ListChecks size={15} /> Próxima verificação sugerida</b><span>{nextCheckText}</span></div><button className="button button-teal button-wide" onClick={() => onAsk()}><MessageCircle size={15} /> Conversar com a IA <ArrowRight size={15} /></button><div className="ai-source-note"><ShieldCheck size={14} /><span>As respostas da IA são sugestões rastreadas às fontes exibidas. Confirme decisões no Fênix.</span></div></aside></div>
      </>}
      <div className="drawer-sync-note"><Cloud size={14} /> Dados da última sincronização · {building.lastUpdated ? formatDate(building.lastUpdated) : 'sem data'} <button onClick={() => onAsk()}><Sparkles size={13} /> Perguntar</button></div>
    </div>
  </section></div>;
}

function UnifiedCopilotSidebar({
  isOpen,
  onClose,
  building,
  buildingDetail,
  currentView,
  buildings,
  metrics,
  processes,
  initialPrompt,
  draftContext,
  isRegisterView,
  onNavigateToRegister
}: {
  isOpen: boolean;
  onClose: () => void;
  building: Building | null;
  buildingDetail?: BuildingDetail | null;
  currentView?: string;
  buildings?: Building[];
  metrics?: { buildings: number; processes: number; analysis: number; attention: number; inspections: number };
  processes?: DashboardProcess[];
  initialPrompt: string;
  draftContext: { currentDraft: any; applyPatch: (patch: any) => void; isEditor: boolean } | null;
  isRegisterView: boolean;
  onNavigateToRegister: (initialDraftPatch?: any) => void;
}) {
  // Fechar com a tecla Escape se a barra estiver aberta
  useEffect(() => {
    if (!isOpen) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [isOpen, onClose]);

  // ================= ESTADOS DO COPILOTO IA =================
  const [copilotLoading, setCopilotLoading] = useState(false);
  const [isStreaming, setIsStreaming] = useState(false);
  const [copilotThinking, setCopilotThinking] = useState('');
  const [copilotPrompt, setCopilotPrompt] = useState('');
  const [appliedNotice, setAppliedNotice] = useState('');
  const [composerFocused, setComposerFocused] = useState(false);
  const [isAssemblingPrompt, setIsAssemblingPrompt] = useState(false);
  const [typewriterText, setTypewriterText] = useState('');

  const abortControllerRef = useRef<AbortController | null>(null);
  const streamingIntervalRef = useRef<any>(null);
  const streamingTargetTextRef = useRef<string>('');
  const streamingDrainedLengthRef = useRef<number>(0);
  const isStreamSourceDoneRef = useRef<boolean>(false);
  const pendingDoneDataRef = useRef<{
    suggestions?: string[];
    appliedChangesSummary?: string[];
    pendingPatch?: any;
  } | null>(null);

  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const draftContentRef = useRef<HTMLDivElement>(null);
  const assembleIntervalRef = useRef<any>(null);
  const typewriterTimeoutRef = useRef<any>(null);
  const lastPromptRef = useRef<string>('');

  // Limpeza de timers e aborts ao desmontar
  useEffect(() => {
    return () => {
      if (abortControllerRef.current) abortControllerRef.current.abort();
      if (streamingIntervalRef.current) clearInterval(streamingIntervalRef.current);
      if (assembleIntervalRef.current) clearInterval(assembleIntervalRef.current);
      if (typewriterTimeoutRef.current) clearTimeout(typewriterTimeoutRef.current);
    };
  }, []);

  const welcomeText = building
    ? `Olá! Sou o Copiloto IA do Fênix Painel. Estou com o contexto completo da edificação "${building.reference}" carregado. Posso analisar seus processos, explicar a situação dos documentos, resumir o histórico ou auxiliar em um novo enquadramento CBMBA. Como posso ajudar?`
    : isRegisterView
    ? 'Olá! Sou o Copiloto IA do Fênix Painel, especialista no Decreto Estadual 16.302/BA e IT-14 do CBMBA. Posso preencher campos na tela em tempo real, sugerir medidas, revisar pendências e calcular o enquadramento do seu projeto.'
    : 'Olá! Sou o Copiloto IA do Fênix Painel. Posso analisar a situação da sua carteira de edificações no CBMBA, orientar sobre processos parados ou notificados e guiar novos cadastros. Como posso ajudar?';

  const defaultSuggestions = building
    ? [
        `✦ Explicar situação de ${building.reference}`,
        '✦ Por que há documentos indisponíveis?',
        '✦ Resumir linha do tempo do processo',
        `✦ Preencher cadastro com dados de ${building.reference}`
      ]
    : isRegisterView
    ? [
        '✦ Auto-revisar e corrigir pendências da tela',
        '✦ Sugerir e marcar medidas da IT-14',
        '✦ Exemplo: Galpão 620 m² em Feira de Santana',
        '✦ Explicar meu enquadramento atual'
      ]
    : [
        '✦ Resumo geral da carteira de edificações',
        '✦ Processos notificados e parados',
        '✦ Iniciar novo cadastro no Fênix'
      ];

  const [copilotMessages, setCopilotMessages] = useState<Array<{
    role: 'user' | 'assistant';
    content: string;
    thinkingSteps?: string[];
    appliedChangesSummary?: string[];
    suggestions?: string[];
    pendingPatch?: any;
    isStreaming?: boolean;
  }>>([
    {
      role: 'assistant',
      content: welcomeText,
      suggestions: defaultSuggestions
    }
  ]);

  useEffect(() => {
    setCopilotMessages((prev) => {
      if (prev.length <= 1 && prev[0]?.role === 'assistant') {
        return [{ role: 'assistant', content: welcomeText, suggestions: defaultSuggestions }];
      }
      return prev;
    });
  }, [building?.id, isRegisterView]);

  useEffect(() => {
    if (draftContentRef.current) {
      draftContentRef.current.scrollTop = draftContentRef.current.scrollHeight;
    }
  }, [copilotMessages, copilotLoading, isStreaming]);

  // ================= TYPEWRITER ANIMADO NO PLACEHOLDER =================
  const typewriterPhrases = building
    ? [
        'Explicar situação e documentos desta edificação...',
        'Por que há documentos pendentes ou indisponíveis?',
        'Resumir histórico e linha do tempo do processo...'
      ]
    : isRegisterView
    ? [
        'Cadastrar galpão de 620 m² ou evento temporário...',
        'Sugerir e marcar medidas de proteção da IT-14...',
        'Auto-revisar e corrigir pendências da tela...'
      ]
    : [
        'Pergunte sobre processos, IT-14 ou cadastro no Fênix...',
        'Quais processos precisam de atenção imediata?',
        'Resumo geral da carteira de edificações...'
      ];

  useEffect(() => {
    let isCancelled = false;
    let phraseIdx = 0;
    let charIdx = 0;
    let isDeleting = false;

    const tick = () => {
      if (isCancelled) return;
      const currentPhrase = typewriterPhrases[phraseIdx % typewriterPhrases.length];

      if (!isDeleting) {
        charIdx++;
        setTypewriterText(currentPhrase.slice(0, charIdx));
        if (charIdx >= currentPhrase.length) {
          typewriterTimeoutRef.current = setTimeout(() => {
            isDeleting = true;
            tick();
          }, 2400);
          return;
        }
        typewriterTimeoutRef.current = setTimeout(tick, 45);
      } else {
        charIdx--;
        setTypewriterText(currentPhrase.slice(0, charIdx));
        if (charIdx <= 0) {
          isDeleting = false;
          phraseIdx++;
          typewriterTimeoutRef.current = setTimeout(tick, 350);
          return;
        }
        typewriterTimeoutRef.current = setTimeout(tick, 22);
      }
    };

    typewriterTimeoutRef.current = setTimeout(tick, 300);

    return () => {
      isCancelled = true;
      if (typewriterTimeoutRef.current) {
        clearTimeout(typewriterTimeoutRef.current);
      }
    };
  }, [building?.id, isRegisterView]);

  // ================= PARAR ■ (ABORT STREAMING) =================
  const handleStopPrompt = useCallback(() => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
    }
    if (streamingIntervalRef.current) {
      clearInterval(streamingIntervalRef.current);
      streamingIntervalRef.current = null;
    }
    setIsStreaming(false);
    setCopilotLoading(false);
    setCopilotThinking('');
    setCopilotMessages((prev) => {
      const lastIdx = prev.length - 1;
      if (lastIdx < 0 || prev[lastIdx].role !== 'assistant') return prev;
      return [
        ...prev.slice(0, lastIdx),
        {
          ...prev[lastIdx],
          content: streamingTargetTextRef.current.slice(0, streamingDrainedLengthRef.current) || prev[lastIdx].content,
          isStreaming: false
        }
      ];
    });
  }, []);

  // ================= DRENADOR FLUIDO DE BUFFER COM CURSOR ▍ =================
  const startDraining = useCallback(() => {
    if (streamingIntervalRef.current) {
      clearInterval(streamingIntervalRef.current);
    }

    streamingIntervalRef.current = setInterval(() => {
      const target = streamingTargetTextRef.current;
      const currentLen = streamingDrainedLengthRef.current;

      if (currentLen < target.length) {
        const remaining = target.length - currentLen;
        // Drena de 3 a 6 caracteres por tick (16ms)
        const step = Math.min(remaining, Math.max(3, Math.min(6, Math.ceil(remaining / 4))));
        const nextLen = currentLen + step;
        streamingDrainedLengthRef.current = nextLen;
        const nextContent = target.slice(0, nextLen);

        setCopilotMessages((prev) => {
          const lastIdx = prev.length - 1;
          if (lastIdx < 0 || prev[lastIdx].role !== 'assistant') return prev;
          return [
            ...prev.slice(0, lastIdx),
            { ...prev[lastIdx], content: nextContent, isStreaming: true }
          ];
        });

        if (draftContentRef.current) {
          draftContentRef.current.scrollTop = draftContentRef.current.scrollHeight;
        }
      } else if (isStreamSourceDoneRef.current) {
        // Fonte finalizou e todos os caracteres do buffer já foram drenados
        clearInterval(streamingIntervalRef.current);
        streamingIntervalRef.current = null;

        const doneData = pendingDoneDataRef.current;
        setCopilotMessages((prev) => {
          const lastIdx = prev.length - 1;
          if (lastIdx < 0 || prev[lastIdx].role !== 'assistant') return prev;
          return [
            ...prev.slice(0, lastIdx),
            {
              ...prev[lastIdx],
              content: target || prev[lastIdx].content,
              isStreaming: false,
              suggestions: doneData?.suggestions || prev[lastIdx].suggestions || [],
              appliedChangesSummary: doneData?.appliedChangesSummary || prev[lastIdx].appliedChangesSummary || [],
              pendingPatch: doneData?.pendingPatch !== undefined ? doneData.pendingPatch : prev[lastIdx].pendingPatch
            }
          ];
        });

        setIsStreaming(false);
        setCopilotLoading(false);
        setCopilotThinking('');

        if (draftContentRef.current) {
          draftContentRef.current.scrollTop = draftContentRef.current.scrollHeight;
        }
      }
    }, 16);
  }, []);

  // ================= ENVIO COM SSE STREAMING REAL + FALLBACKS =================
  const handleSendDraftPrompt = useCallback(async (text: string) => {
    const userMessage = text.trim();
    if (!userMessage || copilotLoading) return;

    if (assembleIntervalRef.current) {
      clearInterval(assembleIntervalRef.current);
      assembleIntervalRef.current = null;
    }
    setIsAssemblingPrompt(false);

    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
    }
    const abortController = new AbortController();
    abortControllerRef.current = abortController;
    const signal = abortController.signal;

    setCopilotLoading(true);
    setIsStreaming(true);
    setCopilotThinking('Analisando diretrizes do Decreto 16.302/BA e dados do Fênix...');
    setCopilotPrompt('');
    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto';
    }
    setAppliedNotice('');

    streamingTargetTextRef.current = '';
    streamingDrainedLengthRef.current = 0;
    isStreamSourceDoneRef.current = false;
    pendingDoneDataRef.current = null;

    setCopilotMessages((prev) => [
      ...prev,
      { role: 'user', content: userMessage },
      { role: 'assistant', content: '', thinkingSteps: [], isStreaming: true }
    ]);

    startDraining();

    const isMatchingDetail = Boolean(buildingDetail && building && buildingDetail.building.id === building.id);

    const buildingProcesses = isMatchingDetail
      ? buildingDetail!.processes.map((p) => ({
          protocol: p.protocol,
          type: p.type,
          status: p.status,
          stage: p.stage,
          updatedAt: p.updatedAt,
          documents: (p.documents || []).map((d) => ({
            name: d.name,
            type: d.type,
            status: d.status,
            available: d.available,
            availabilityMessage: d.availabilityMessage
          })),
          timeline: (p.timeline || []).slice(0, 10).map((t) => ({
            label: t.label,
            date: t.date,
            done: t.done,
            current: t.current
          }))
        }))
      : building
      ? (processes && processes.length > 0
          ? processes.filter((p) => p.buildingId === building.id)
          : (building.protocol ? [{
              protocol: building.protocol,
              type: building.processType,
              status: building.status,
              stage: building.stage,
              updatedAt: building.lastUpdated || ''
            }] : [])
        ).map((p) => ({
          protocol: p.protocol,
          type: p.type,
          status: p.status,
          stage: p.stage,
          updatedAt: p.updatedAt,
          documents: [],
          timeline: []
        }))
      : [];

    const buildingPayload = building
      ? {
          id: building.id,
          reference: building.reference,
          municipality: building.municipality,
          address: isMatchingDetail ? (buildingDetail!.building.address || building.address) : building.address,
          area: String(isMatchingDetail ? (buildingDetail!.building.totalArea || buildingDetail!.building.buildingArea || building.area || '') : (building.area || '')),
          floors: String(isMatchingDetail ? (buildingDetail!.building.floors || building.floors || '') : (building.floors || '')),
          height: isMatchingDetail ? (buildingDetail!.building.height || building.height || '') : (building.height || ''),
          occupation: isMatchingDetail ? (buildingDetail!.building.use || '') : '',
          processes: buildingProcesses
        }
      : null;

    const requestPayload = {
      message: userMessage,
      currentDraft: draftContext?.currentDraft || INITIAL_EMPTY_DRAFT,
      history: copilotMessages.slice(-6).map((m) => ({ role: m.role, content: m.content })),
      buildingId: building?.id || null,
      systemContext: {
        currentView: currentView || (isRegisterView ? 'register' : 'buildings'),
        activeBuilding: buildingPayload,
        metricsSummary: metrics ? {
          buildings: metrics.buildings,
          processes: metrics.processes,
          attention: metrics.attention,
          analysis: metrics.analysis
        } : null,
        buildingsOverview: (buildings || []).slice(0, 15).map((b) => ({
          id: b.id,
          reference: b.reference,
          municipality: b.municipality,
          status: b.status,
          stage: b.stage
        }))
      }
    };

    let sseCompleted = false;

    try {
      // 1. Tenta SSE streaming real (/api/drafts/ai-assistant/stream)
      const sseRes = await fetch('/api/drafts/ai-assistant/stream', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Accept': 'text/event-stream'
        },
        body: JSON.stringify(requestPayload),
        signal
      });

      if (!sseRes.ok || !sseRes.body) {
        throw new Error(`SSE stream indisponível (${sseRes.status})`);
      }

      const reader = sseRes.body.getReader();
      const decoder = new TextDecoder('utf-8');
      let buffer = '';

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop() || '';

        for (const line of lines) {
          const trimmed = line.trim();
          if (!trimmed.startsWith('data:')) continue;
          const jsonStr = trimmed.slice(5).trim();
          if (!jsonStr) continue;

          try {
            const event = JSON.parse(jsonStr);
            if (event.type === 'thinking') {
              if (event.step) {
                setCopilotThinking(event.step);
                setCopilotMessages((prev) => {
                  const lastIdx = prev.length - 1;
                  if (lastIdx < 0 || prev[lastIdx].role !== 'assistant') return prev;
                  const steps = prev[lastIdx].thinkingSteps || [];
                  if (!steps.includes(event.step)) {
                    return [
                      ...prev.slice(0, lastIdx),
                      { ...prev[lastIdx], thinkingSteps: [...steps, event.step] }
                    ];
                  }
                  return prev;
                });
              }
            } else if (event.type === 'delta') {
              if (event.text) {
                streamingTargetTextRef.current += event.text;
              }
            } else if (event.type === 'done') {
              sseCompleted = true;
              if (event.reply) {
                streamingTargetTextRef.current = event.reply;
              }
              if (event.formPatch && draftContext?.applyPatch && isRegisterView) {
                draftContext.applyPatch(event.formPatch);
                setAppliedNotice('Alterações aplicadas na tela de cadastro!');
                setTimeout(() => setAppliedNotice(''), 3500);
              }
              pendingDoneDataRef.current = {
                suggestions: event.suggestions || [],
                appliedChangesSummary: event.appliedChangesSummary || event.appliedChanges || [],
                pendingPatch: !draftContext?.applyPatch && event.formPatch ? event.formPatch : undefined
              };
              isStreamSourceDoneRef.current = true;
            } else if (event.type === 'error') {
              throw new Error(event.error || 'Falha no streaming');
            }
          } catch {
            // Linha corrompida ou JSON parcial ignorado
          }
        }
      }

      if (!sseCompleted && !signal.aborted) {
        isStreamSourceDoneRef.current = true;
      }
    } catch {
      if (signal.aborted) return;

      // 2. Fallback automático para POST /api/drafts/ai-assistant ou generateLocalAiAssistantFallback
      let fallbackRes: DraftAiAssistantResponse;
      try {
        fallbackRes = await api<DraftAiAssistantResponse>('/api/drafts/ai-assistant', {
          method: 'POST',
          body: JSON.stringify(requestPayload),
          signal
        });
      } catch {
        if (signal.aborted) return;
        fallbackRes = generateLocalAiAssistantFallback(
          userMessage,
          draftContext?.currentDraft || INITIAL_EMPTY_DRAFT,
          Number(draftContext?.currentDraft?.edification?.building_area) || Number(buildingPayload?.area) || 500,
          { sigla: 'PTS', nome: 'Processo Técnico Simplificado', motivo: 'Área calculada dentro dos limites', isPts: true },
          buildingPayload
        );
      }

      if (signal.aborted) return;

      if (fallbackRes.formPatch && draftContext?.applyPatch && isRegisterView) {
        draftContext.applyPatch(fallbackRes.formPatch);
        setAppliedNotice('Alterações aplicadas na tela de cadastro!');
        setTimeout(() => setAppliedNotice(''), 3500);
      }

      streamingTargetTextRef.current = fallbackRes.reply;
      pendingDoneDataRef.current = {
        suggestions: fallbackRes.suggestions || [],
        appliedChangesSummary: fallbackRes.appliedChangesSummary || [],
        pendingPatch: !draftContext?.applyPatch && fallbackRes.formPatch ? fallbackRes.formPatch : undefined
      };

      if (fallbackRes.thinkingSteps?.length) {
        setCopilotMessages((prev) => {
          const lastIdx = prev.length - 1;
          if (lastIdx < 0 || prev[lastIdx].role !== 'assistant') return prev;
          return [
            ...prev.slice(0, lastIdx),
            { ...prev[lastIdx], thinkingSteps: fallbackRes.thinkingSteps }
          ];
        });
      }

      isStreamSourceDoneRef.current = true;
    }
  }, [
    copilotLoading,
    copilotMessages,
    building,
    buildingDetail,
    currentView,
    buildings,
    metrics,
    processes,
    draftContext,
    isRegisterView,
    startDraining
  ]);

  // ================= ANIMAÇÃO DO PROMPT SENDO MONTADO (HORIZONX) =================
  const animateAssembleAndSend = useCallback((targetText: string) => {
    const text = targetText.trim();
    if (!text || copilotLoading || isAssemblingPrompt) return;

    if (assembleIntervalRef.current) {
      clearInterval(assembleIntervalRef.current);
    }

    setIsAssemblingPrompt(true);
    setComposerFocused(true);
    setCopilotPrompt('');

    if (textareaRef.current) {
      textareaRef.current.focus();
      textareaRef.current.style.height = 'auto';
    }

    const duration = 240; // ~240ms no total (faixa 220ms - 280ms)
    const stepInterval = 18;
    const totalSteps = Math.max(8, Math.floor(duration / stepInterval));
    let currentStep = 0;

    assembleIntervalRef.current = setInterval(() => {
      currentStep += 1;
      const progress = Math.min(1, currentStep / totalSteps);
      const charsToShow = Math.ceil(progress * text.length);
      const slice = text.slice(0, charsToShow);

      setCopilotPrompt(slice);
      if (textareaRef.current) {
        textareaRef.current.style.height = 'auto';
        textareaRef.current.style.height = `${Math.min(textareaRef.current.scrollHeight, 120)}px`;
      }

      if (currentStep >= totalSteps) {
        clearInterval(assembleIntervalRef.current);
        assembleIntervalRef.current = null;
        setCopilotPrompt(text);
        setTimeout(() => {
          setIsAssemblingPrompt(false);
          void handleSendDraftPrompt(text);
        }, 40);
      }
    }, stepInterval);
  }, [copilotLoading, isAssemblingPrompt, handleSendDraftPrompt]);

  // Se initialPrompt for passado e a barra abrir, dispara com a montagem animada!
  useEffect(() => {
    if (isOpen && initialPrompt && initialPrompt !== lastPromptRef.current) {
      lastPromptRef.current = initialPrompt;
      animateAssembleAndSend(initialPrompt);
    }
  }, [isOpen, initialPrompt, animateAssembleAndSend]);

  const isComposerExpanded =
    composerFocused ||
    Boolean(copilotPrompt.trim()) ||
    isAssemblingPrompt ||
    copilotLoading ||
    isStreaming;

  return (
    <aside
      className={`copilot-sidebar-right ${isOpen ? 'open' : ''}`}
      aria-label="Copiloto IA do Fênix Painel"
    >
      <header className="copilot-sidebar-header">
        <div className="copilot-header-top">
          <div className="copilot-brand-badge">
            <span className="copilot-brand-icon">
              <Sparkles size={18} />
            </span>
            <div className="copilot-brand-info">
              <h3>✦ Copiloto IA</h3>
              <p>{building ? `Edificação: ${building.reference}` : 'Especialista CBMBA · IT-14 & Gestão Fênix'}</p>
            </div>
          </div>
          <button
            type="button"
            className="icon-button copilot-close-btn"
            onClick={onClose}
            aria-label="Recolher Copiloto IA"
            title="Recolher Copiloto"
          >
            <PanelRightClose size={18} />
          </button>
        </div>

        {building && (
          <div className="copilot-active-building-badge">
            <Building2 size={13} />
            <span>Edificação em foco: <strong>{building.reference}</strong>{building.municipality ? ` (${building.municipality})` : ''}</span>
          </div>
        )}
      </header>

      {appliedNotice && (
        <div className="copilot-toast-applied animate-fade-in">
          <CheckCircle2 size={14} /> {appliedNotice}
        </div>
      )}

      <div className="copilot-sidebar-body" ref={draftContentRef}>
        <div className="copilot-chips-row">
          {building && !isRegisterView ? (
            <>
              <button
                type="button"
                className="copilot-chip-action copilot-chip-highlight"
                onClick={() => animateAssembleAndSend(`Explicar situação da edificação ${building.reference}`)}
                disabled={copilotLoading}
              >
                <Sparkles size={13} /> Explicar situação de {building.reference}
              </button>
              <button
                type="button"
                className="copilot-chip-action"
                onClick={() => animateAssembleAndSend('Por que há documentos indisponíveis?')}
                disabled={copilotLoading}
              >
                <FileText size={13} /> Documentos indisponíveis?
              </button>
              <button
                type="button"
                className="copilot-chip-action"
                onClick={() => animateAssembleAndSend(`Resumir linha do tempo do processo de ${building.reference}`)}
                disabled={copilotLoading}
              >
                <CalendarClock size={13} /> Resumir linha do tempo
              </button>
              <button
                type="button"
                className="copilot-chip-action"
                onClick={() => animateAssembleAndSend(`Preencher novo cadastro com os dados da edificação ${building.reference}`)}
                disabled={copilotLoading}
              >
                <Building2 size={13} /> Preencher cadastro com esta edificação
              </button>
            </>
          ) : isRegisterView ? (
            <>
              <button
                type="button"
                className="copilot-chip-action"
                onClick={() => animateAssembleAndSend('Auto-revisar e corrigir pendências da tela')}
                disabled={copilotLoading}
              >
                <Sparkles size={13} /> Auto-revisar pendências
              </button>
              <button
                type="button"
                className="copilot-chip-action"
                onClick={() => animateAssembleAndSend('Sugerir e marcar medidas da IT-14')}
                disabled={copilotLoading}
              >
                <ShieldCheck size={13} /> Sugerir medidas IT-14
              </button>
              <button
                type="button"
                className="copilot-chip-action"
                onClick={() => animateAssembleAndSend('Exemplo: Galpão 620 m² em Feira de Santana')}
                disabled={copilotLoading}
              >
                <Building2 size={13} /> Galpão 620 m² (FSA)
              </button>
              <button
                type="button"
                className="copilot-chip-action"
                onClick={() => animateAssembleAndSend('Explicar meu enquadramento atual')}
                disabled={copilotLoading}
              >
                <Info size={13} /> Explicar enquadramento
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                className="copilot-chip-action copilot-chip-highlight"
                onClick={() => animateAssembleAndSend('Analise o resumo geral da carteira de edificações e processos acompanhados.')}
                disabled={copilotLoading}
              >
                <Sparkles size={13} /> Resumo geral da carteira
              </button>
              <button
                type="button"
                className="copilot-chip-action"
                onClick={() => animateAssembleAndSend('Quais processos estão notificados ou precisam de atenção imediata?')}
                disabled={copilotLoading}
              >
                <CircleAlert size={13} /> Processos com pendência
              </button>
              <button
                type="button"
                className="copilot-chip-action"
                onClick={() => onNavigateToRegister()}
                disabled={copilotLoading}
              >
                <Plus size={13} /> Iniciar novo cadastro no Fênix
              </button>
            </>
          )}
        </div>

        <div className="copilot-chat-history">
          {copilotMessages.map((msg, idx) => (
            <div key={idx} className={`copilot-message message-${msg.role}`}>
              {msg.isStreaming && !msg.content ? (
                <div className="ai-thinking-pill">
                  <LoaderCircle size={14} className="spin text-teal" />
                  <span className="text-rainbow-shimmer">{copilotThinking || 'Consultando diretrizes CBMBA...'}</span>
                </div>
              ) : (
                <div className="message-text">
                  {msg.content}
                  {msg.isStreaming && <span className="copilot-streaming-caret" aria-hidden="true">▍</span>}
                </div>
              )}

              {msg.thinkingSteps && msg.thinkingSteps.length > 0 && (
                <div className="copilot-thinking-box">
                  <strong>Linha de Raciocínio CBMBA:</strong>
                  {msg.thinkingSteps.map((stepItem, sIdx) => (
                    <span key={sIdx}>• {stepItem}</span>
                  ))}
                </div>
              )}

              {msg.appliedChangesSummary && msg.appliedChangesSummary.length > 0 && isRegisterView && (
                <div className="copilot-applied-badges">
                  {msg.appliedChangesSummary.map((item, bIdx) => (
                    <span key={bIdx} className="copilot-applied-badge">
                      <CheckCircle2 size={12} /> {item}
                    </span>
                  ))}
                </div>
              )}

              {msg.pendingPatch && !isRegisterView && /cadastr|preench|iniciar/i.test(copilotMessages[idx - 1]?.content || '') && (
                <button
                  type="button"
                  className="button button-horizon-ai button-xs mt-2"
                  onClick={() => onNavigateToRegister(msg.pendingPatch)}
                >
                  <Plus size={13} /> Abrir Cadastro no Fênix e Aplicar
                </button>
              )}

              {msg.suggestions && msg.suggestions.length > 0 && !msg.isStreaming && (
                <div className="copilot-chips-row mt-1">
                  {msg.suggestions.map((sug, sgIdx) => (
                    <button
                      key={sgIdx}
                      type="button"
                      className="copilot-chip-action"
                      onClick={() => animateAssembleAndSend(sug)}
                      disabled={copilotLoading}
                    >
                      {sug}
                    </button>
                  ))}
                </div>
              )}
            </div>
          ))}
        </div>
      </div>

      <footer className="copilot-sidebar-footer">
        <div className={`copilot-sidebar-composer ${isComposerExpanded ? 'expanded' : 'collapsed'} ${copilotLoading ? 'loading' : ''}`}>
          {!isComposerExpanded ? (
            <div
              className="copilot-composer-pill-trigger"
              onClick={() => {
                setComposerFocused(true);
                setTimeout(() => textareaRef.current?.focus(), 40);
              }}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  setComposerFocused(true);
                  setTimeout(() => textareaRef.current?.focus(), 40);
                }
              }}
            >
              <div className="copilot-composer-pill-content">
                <Sparkles size={14} className="copilot-composer-sparkle" />
                <span className="copilot-composer-typewriter-text">
                  {typewriterText}
                  <span className="composer-typewriter-cursor">|</span>
                </span>
              </div>
              <div className="copilot-composer-pill-badge">
                ✦ Prompt Composer
              </div>
            </div>
          ) : (
            <form
              className="copilot-composer-form"
              onSubmit={(e) => {
                e.preventDefault();
                if (copilotLoading || isStreaming) {
                  handleStopPrompt();
                } else if (copilotPrompt.trim()) {
                  void handleSendDraftPrompt(copilotPrompt);
                }
              }}
            >
              <div className="copilot-composer-input-area">
                <textarea
                  ref={textareaRef}
                  rows={1}
                  value={copilotPrompt}
                  placeholder={
                    isRegisterView
                      ? "Ex: 'Muda a área para 520m² e marca hidrantes'..."
                      : building
                      ? `Pergunte sobre ${building.reference}, documentos ou processos...`
                      : "Pergunte sobre seus processos, carteira ou consulte a IT-14..."
                  }
                  onChange={(e) => {
                    setCopilotPrompt(e.target.value);
                    const el = e.target;
                    el.style.height = 'auto';
                    el.style.height = `${Math.min(el.scrollHeight, 120)}px`;
                  }}
                  onFocus={() => setComposerFocused(true)}
                  onBlur={() => {
                    if (!copilotPrompt.trim() && !isAssemblingPrompt && !copilotLoading && !isStreaming) {
                      setComposerFocused(false);
                    }
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey) {
                      e.preventDefault();
                      if (copilotPrompt.trim() && !copilotLoading && !isAssemblingPrompt) {
                        void handleSendDraftPrompt(copilotPrompt);
                      }
                    }
                  }}
                  disabled={copilotLoading}
                />
              </div>

              <div className="copilot-composer-bottom-bar">
                <div className="copilot-composer-context-pills">
                  <span className="composer-pill-tag tag-primary">
                    ✦ CBMBA · IT-14
                  </span>
                  {building ? (
                    <span className="composer-pill-tag tag-secondary" title={building.reference}>
                      <Building2 size={11} /> {building.reference.length > 18 ? building.reference.slice(0, 16) + '...' : building.reference}
                    </span>
                  ) : isRegisterView ? (
                    <span className="composer-pill-tag tag-secondary">
                      <FileText size={11} /> Cadastro
                    </span>
                  ) : (
                    <span className="composer-pill-tag tag-secondary">
                      <Sparkles size={11} /> Geral
                    </span>
                  )}
                </div>

                <div className="copilot-composer-actions">
                  {copilotLoading || isStreaming ? (
                    <button
                      type="button"
                      className="button-composer-action button-composer-stop"
                      onClick={handleStopPrompt}
                      title="Parar resposta da IA"
                      aria-label="Parar resposta da IA"
                    >
                      <Square size={10} fill="currentColor" />
                      <span>Parar</span>
                    </button>
                  ) : (
                    <button
                      type="submit"
                      className="button-composer-action button-composer-send"
                      disabled={!copilotPrompt.trim() || isAssemblingPrompt}
                      title="Enviar prompt"
                      aria-label="Enviar prompt"
                    >
                      <Send size={14} />
                    </button>
                  )}
                </div>
              </div>
            </form>
          )}
        </div>
      </footer>
    </aside>
  );
}

function AiPanel({ building, initialPrompt, onClose }: { building: Building | null; initialPrompt: string; onClose: () => void }) {
  return (
    <UnifiedCopilotSidebar
      isOpen={true}
      onClose={onClose}
      building={building}
      initialPrompt={initialPrompt}
      draftContext={null}
      isRegisterView={false}
      onNavigateToRegister={() => undefined}
    />
  );
}

function UserPreferences() {
  const [value, setValue] = useState({ syncIntervalMinutes: 30, aiDataAccess: true, aiIncludeDocuments: true, aiMaxProcesses: 1000, aiCustomPrompt: '', aiResponsePrompt: 'Explique os processos de incêndio em português simples, priorize pendências e próximos passos práticos e seja conciso.' });
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { api<typeof value>('/api/settings/preferences').then(setValue).catch((e) => setError(e.message)); }, []);
  async function save(event: FormEvent) {
    event.preventDefault(); setBusy(true); setSaved(false); setError('');
    try { await api('/api/settings/preferences', { method: 'PUT', body: JSON.stringify(value) }); setSaved(true); }
    catch (e) { setError(e instanceof Error ? e.message : 'Não foi possível salvar as preferências.'); }
    finally { setBusy(false); }
  }
  const toggle = (key: 'aiDataAccess' | 'aiIncludeDocuments') => <label className="preference-toggle"><span><b>{key === 'aiDataAccess' ? 'Permitir acesso aos dados do Fênix' : 'Incluir nomes e metadados de documentos'}</b><small>{key === 'aiDataAccess' ? 'Controla se edificações e processos sincronizados entram no contexto da IA.' : 'Desative para omitir documentos das perguntas e respostas.'}</small></span><input type="checkbox" role="switch" checked={value[key]} onChange={(event) => setValue({ ...value, [key]: event.target.checked })} /></label>;
  return <section className="settings-card"><div className="settings-card-heading"><span className="settings-card-icon"><Settings size={19} /></span><div><h2>IA e atualização automática</h2><p>Defina o contexto enviado à IA e a frequência das consultas ao Fênix.</p></div></div><form className="settings-form preferences-form" onSubmit={save}><label>Intervalo de sincronização (minutos)<input type="number" min="0" max="1440" step="1" value={value.syncIntervalMinutes} onChange={(e) => setValue({ ...value, syncIntervalMinutes: Number(e.target.value) })} /></label><small className="field-hint">Use 0 para desativar consultas automáticas. O mínimo ativo é 5 minutos; consultas manuais continuam disponíveis.</small><div className="preference-toggle-grid">{toggle('aiDataAccess')}{toggle('aiIncludeDocuments')}</div><label>Limite de processos enviados por consulta<input type="number" min="1" max="1000" value={value.aiMaxProcesses} onChange={(e) => setValue({ ...value, aiMaxProcesses: Number(e.target.value) })} /></label><small className="field-hint">A IA usa os processos mais recentes até esse limite. Menos registros reduzem o contexto enviado.</small><label>Prompt de resposta da IA<textarea rows={6} maxLength={5000} value={value.aiResponsePrompt} onChange={(e) => setValue({ ...value, aiResponsePrompt: e.target.value })} /></label><small className="field-hint">Define o foco, o tom e o nível de detalhe da resposta. As regras de segurança e a exigência de usar apenas dados disponíveis continuam protegidas.</small><label>Orientações adicionais<textarea rows={3} maxLength={3000} value={value.aiCustomPrompt} onChange={(e) => setValue({ ...value, aiCustomPrompt: e.target.value })} placeholder="Ex.: destaque primeiro documentos pendentes e próximos passos." /></label><small className="field-hint">Use para acrescentar preferências específicas à orientação principal.</small>{saved && <div className="settings-message">Preferências salvas.</div>}{error && <div className="settings-message error">{error}</div>}<div className="settings-actions"><button className="button button-teal" disabled={busy}>{busy ? <LoaderCircle size={15} className="spin" /> : <Check size={15} />} Salvar preferências</button></div></form></section>;
}

function ProcessMenuSettings() {
  const [filters, setFilters] = useState<ProcessMenuFilters>(DEFAULT_PROCESS_MENU_FILTERS);
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => { api<{ filters: ProcessMenuFilters }>('/api/settings/process-menu-filters').then((result) => setFilters(result.filters)).catch((e) => setError(e.message)); }, []);
  const update = (key: ProcessMenuKey, field: keyof ProcessMenuFilter, value: string | string[]) => {
    setFilters((current) => ({ ...current, [key]: { ...current[key], [field]: value } }));
    setSaved(false); setError('');
  };
  async function save(event: FormEvent) {
    event.preventDefault(); setBusy(true); setSaved(false); setError('');
    const normalized = Object.fromEntries(Object.entries(filters).map(([key, filter]) => [key, {
      ...filter,
      typeTerms: filter.typeTerms.map((term) => term.trim()).filter(Boolean),
      stageTerms: filter.stageTerms.map((term) => term.trim()).filter(Boolean)
    }])) as ProcessMenuFilters;
    try {
      const result = await api<{ filters: ProcessMenuFilters }>('/api/settings/process-menu-filters', { method: 'PUT', body: JSON.stringify({ filters: normalized }) });
      setFilters(result.filters); setSaved(true);
    } catch (e) { setError(e instanceof Error ? e.message : 'Não foi possível salvar os filtros.'); }
    finally { setBusy(false); }
  }
  return <section className="settings-card"><div className="settings-card-heading"><span className="settings-card-icon connection-icon"><Filter size={19} /></span><div><h2>Filtros dos menus</h2><p>Defina quais processos aparecem nas listas de acompanhamento. As alterações são compartilhadas pela conta da empresa.</p></div></div><form className="settings-form menu-filter-form" onSubmit={(event) => void save(event)}><p className="field-hint menu-filter-explainer">Informe termos simples, um por linha. A comparação ignora maiúsculas e acentos. Dentro de cada campo, basta um termo corresponder; escolha abaixo se os grupos preenchidos devem corresponder todos ou qualquer um.</p>{(Object.keys(PROCESS_MENU_LABELS) as ProcessMenuKey[]).map((key) => <fieldset className="menu-filter-card" key={key}><legend>{PROCESS_MENU_LABELS[key]}</legend><div className="menu-filter-fields"><label>Tipo de processo<textarea rows={3} maxLength={1600} value={filters[key].typeTerms.join('\n')} onChange={(event) => update(key, 'typeTerms', event.target.value.split('\n').slice(0, 20))} placeholder="Ex.: Projeto técnico" /></label><label>Situação ou etapa<textarea rows={3} maxLength={1600} value={filters[key].stageTerms.join('\n')} onChange={(event) => update(key, 'stageTerms', event.target.value.split('\n').slice(0, 20))} placeholder="Ex.: Em análise" /></label></div><label className="menu-filter-join">Quando os dois campos tiverem termos<select value={filters[key].join} onChange={(event) => update(key, 'join', event.target.value as ProcessMenuFilter['join'])}><option value="all">Exigir correspondência nos dois grupos</option><option value="any">Aceitar correspondência em qualquer grupo</option></select></label><small className="field-hint">Preencha ao menos um dos campos. O processo precisa corresponder às regras deste menu para aparecer na lista.</small></fieldset>)}{saved && <div className="settings-message">Filtros salvos e aplicados às tabelas e aos indicadores.</div>}{error && <div className="settings-message error">{error}</div>}<div className="settings-actions"><button className="button button-teal" disabled={busy}>{busy ? <LoaderCircle size={15} className="spin" /> : <Check size={15} />} Salvar filtros</button></div></form></section>;
}

function RenewalSettings() {
  const [days, setDays] = useState(60);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  useEffect(() => { api<{ overdueLimitDays: number }>('/api/settings/renewals').then((result) => setDays(result.overdueLimitDays)).catch((e) => setError(e.message)); }, []);
  async function save(event: FormEvent) {
    event.preventDefault(); setBusy(true); setMessage(''); setError('');
    try { const result = await api<{ overdueLimitDays: number }>('/api/settings/renewals', { method: 'PUT', body: JSON.stringify({ overdueLimitDays: days }) }); setDays(result.overdueLimitDays); setMessage('Limite de exibição salvo.'); }
    catch (e) { setError(e instanceof Error ? e.message : 'Não foi possível salvar o limite.'); }
    finally { setBusy(false); }
  }
  return <section className="settings-card"><div className="settings-card-heading"><span className="settings-card-icon"><CalendarClock size={19} /></span><div><h2>Renovações</h2><p>Defina por quantos dias os certificados vencidos permanecem na lista ativa.</p></div></div><form className="settings-form renewal-settings-form" onSubmit={(event) => void save(event)}><label>Limite de exibição de renovações vencidas (dias)<input type="number" min="0" max="365" step="1" value={days} onChange={(event) => setDays(Number(event.target.value))} /></label><small className="field-hint">Após esse prazo, os vencidos saem da lista ativa. Use 0 para ocultar assim que vencer. O padrão é 60 dias.</small>{message && <div className="settings-message">{message}</div>}{error && <div className="settings-message error">{error}</div>}<div className="settings-actions"><button className="button button-teal" disabled={busy || days < 0 || days > 365}>{busy ? <LoaderCircle size={15} className="spin" /> : <Check size={15} />} Salvar limite</button></div></form></section>;
}

function OdooIntegrationSettings() {
  type OdooSettingsView = { configured: boolean; apiKeyConfigured: boolean; url: string; database: string; reason?: string };
  const [settings, setSettings] = useState<OdooSettingsView | null>(null);
  const [url, setUrl] = useState('');
  const [database, setDatabase] = useState('');
  const [apiKey, setApiKey] = useState('');
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  useEffect(() => {
    api<OdooSettingsView>('/api/settings/odoo').then((result) => {
      setSettings(result); setUrl(result.url); setDatabase(result.database);
    }).catch((loadError) => setError(loadError instanceof Error ? loadError.message : 'Não foi possível carregar a integração Odoo.'))
      .finally(() => setLoading(false));
  }, []);
  async function save(event: FormEvent) {
    event.preventDefault(); setBusy(true); setMessage(''); setError('');
    try {
      const result = await api<{ configured: boolean; apiKeyConfigured: boolean; url: string; database: string }>('/api/settings/odoo', { method: 'PUT', body: JSON.stringify({ url, database, apiKey }) });
      setSettings(result); setUrl(result.url); setDatabase(result.database); setApiKey('');
      setMessage('Configuração Odoo salva e chave criptografada no armazenamento local.');
    } catch (saveError) { setError(saveError instanceof Error ? saveError.message : 'Não foi possível salvar a integração Odoo.'); }
    finally { setBusy(false); }
  }
  async function test() {
    setBusy(true); setMessage(''); setError('');
    try {
      const result = await api<{ message: string }>('/api/settings/odoo/test', { method: 'POST', body: JSON.stringify({ url, database, apiKey }) });
      setMessage(result.message);
    } catch (testError) { setError(testError instanceof Error ? testError.message : 'Não foi possível validar a conexão.'); }
    finally { setBusy(false); }
  }
  async function remove() {
    setBusy(true); setMessage(''); setError('');
    try {
      await api('/api/settings/odoo', { method: 'DELETE' });
      setSettings({ configured: false, apiKeyConfigured: false, url: '', database: '' }); setUrl(''); setDatabase(''); setApiKey('');
      setMessage('Configuração e chave Odoo removidas do armazenamento local.');
    } catch (removeError) { setError(removeError instanceof Error ? removeError.message : 'Não foi possível remover a integração.'); }
    finally { setBusy(false); }
  }
  const disabled = loading || busy || settings?.reason === 'demo';
  return <section className="settings-card">
    <div className="settings-card-heading"><span className="settings-card-icon connection-icon"><Cloud size={19} /></span><div><h2>Integração Odoo</h2><p>Conecte o painel ao Odoo para consultar projetos e registrar ações no Chatter.</p></div>{loading ? <SkeletonBlock width={110} height={22} borderRadius={12} /> : <span className={`settings-status ${settings?.configured ? 'active' : ''}`}><i />{settings?.configured ? 'Configurado' : settings?.reason === 'demo' ? 'Indisponível na demonstração' : 'Precisa configurar'}</span>}</div>
    {settings?.reason === 'demo' && <div className="settings-message">A integração Odoo pode ser configurada pela conta Fênix da empresa.</div>}
    {loading ? <div className="odoo-settings-loading-wrap">
      <div style={{ marginBottom: 14 }}>
        <WordCarouselLoader
          size="sm"
          prefix="Verificando"
          words={["configuração do Odoo", "credenciais salvas", "estado da integração"]}
        />
      </div>
      <div style={{ display: 'grid', gap: 14 }}>
        <div>
          <SkeletonBlock width={130} height={12} style={{ marginBottom: 6 }} />
          <SkeletonBlock width="100%" height={43} borderRadius={8} />
        </div>
        <div>
          <SkeletonBlock width={100} height={12} style={{ marginBottom: 6 }} />
          <SkeletonBlock width="100%" height={43} borderRadius={8} />
        </div>
        <div>
          <SkeletonBlock width={140} height={12} style={{ marginBottom: 6 }} />
          <SkeletonBlock width="100%" height={43} borderRadius={8} />
        </div>
      </div>
    </div> : <form className="settings-form odoo-settings-form" onSubmit={(event) => void save(event)}>
      <label>URL base da Odoo<input type="url" inputMode="url" autoComplete="url" maxLength={2048} required placeholder="https://sua-instancia.odoo.com" value={url} onChange={(event) => setUrl(event.target.value)} disabled={disabled} /></label>
      <small className="field-hint">Use a origem HTTPS da instância, sem usuário, senha ou caminho /json/2. Para desenvolvimento local, HTTP em localhost é aceito.</small>
      <label>Banco de dados<input maxLength={150} autoComplete="off" placeholder="Opcional quando o domínio identifica a base" value={database} onChange={(event) => setDatabase(event.target.value)} disabled={disabled} /></label>
      <label>Chave da API JSON-2<div className="settings-secret-field"><input type="password" autoComplete="new-password" maxLength={4096} placeholder={settings?.apiKeyConfigured ? 'Chave armazenada · em branco para manter' : 'Cole a chave de API do usuário técnico'} value={apiKey} onChange={(event) => setApiKey(event.target.value)} required={!settings?.apiKeyConfigured} disabled={disabled} /><LockKeyhole size={16} /></div></label>
      <small className="field-hint">A chave fica criptografada com AES-256-GCM no banco local. Ela nunca é exibida novamente. Deixe o campo vazio para manter a chave salva ou informe outra para substituí-la.</small>
      <div className="settings-data-note"><ShieldCheck size={16} /><span><b>Acesso limitado pelo próprio Odoo</b><small>Use um usuário técnico dedicado com permissões mínimas aos projetos, tarefas, atividades, mensagens e anexos necessários.</small></span></div>
      {message && <div className="settings-message">{message}</div>}{error && <div className="settings-message error">{error}</div>}
      <div className="settings-actions"><button type="submit" className="button button-teal" disabled={disabled || !url.trim()}>{busy ? <LoaderCircle size={15} className="spin" /> : <Check size={15} />} Salvar configuração</button><button type="button" className="button button-outline" onClick={() => void test()} disabled={disabled || !url.trim() || (!apiKey.trim() && !settings?.apiKeyConfigured)}>{busy ? <LoaderCircle size={15} className="spin" /> : <RefreshCw size={15} />} Testar conexão</button>{settings?.configured && <button type="button" className="button button-danger" onClick={() => void remove()} disabled={disabled}>Remover integração</button>}</div>
    </form>}
  </section>;
}

type CertificateExpirySettings = { days: number[]; time: string; timeZone: string; includePrimary: boolean };
type CertificateExpiryLastCheck = { checkedAt: string; localDate: string; timeZone: string } | null;

function CertificateExpiryIntegration() {
  const [daysText, setDaysText] = useState('30');
  const [time, setTime] = useState('08:00');
  const [timeZone, setTimeZone] = useState('America/Bahia');
  const [includePrimary, setIncludePrimary] = useState(false);
  const [lastCheck, setLastCheck] = useState<CertificateExpiryLastCheck>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [dedicated, setDedicated] = useState(false);
  const [editingDedicated, setEditingDedicated] = useState(false);
  const [dedicatedUrl, setDedicatedUrl] = useState('');
  const [hookMessage, setHookMessage] = useState('');
  const [hookError, setHookError] = useState('');
  const [hookBusy, setHookBusy] = useState(false);
  useEffect(() => {
    api<{ configured: boolean }>('/api/settings/certificate-expiry/webhook').then((result) => setDedicated(result.configured)).catch((e) => setHookError(e.message));
    api<{ settings: CertificateExpirySettings; lastCheck: CertificateExpiryLastCheck }>('/api/settings/certificate-expiry').then(({ settings, lastCheck: check }) => {
      setDaysText(settings.days.join(', ')); setTime(settings.time); setTimeZone(settings.timeZone); setIncludePrimary(settings.includePrimary); setLastCheck(check);
    }).catch((e) => setError(e.message));
  }, []);
  async function save(event: FormEvent) {
    event.preventDefault(); setBusy(true); setMessage(''); setError('');
    try {
      const days = daysText.split(/[,\s;]+/).filter(Boolean).map(Number);
      const result = await api<{ settings: CertificateExpirySettings }>('/api/settings/certificate-expiry', { method: 'PUT', body: JSON.stringify({ settings: { days, time, timeZone: timeZone.trim(), includePrimary } }) });
      setDaysText(result.settings.days.join(', ')); setMessage(result.settings.days.length ? 'Avisos de validade salvos.' : 'Avisos de validade desativados.');
    } catch (e) { setError(e instanceof Error ? e.message : 'Não foi possível salvar os avisos de validade.'); }
    finally { setBusy(false); }
  }
  async function hookRequest(run: () => Promise<string>, fallback: string, pending = '') {
    setHookBusy(true); setHookError(''); setHookMessage(pending);
    try { setHookMessage(await run()); }
    catch (e) { setHookError(e instanceof Error ? e.message : fallback); setHookMessage(''); }
    finally { setHookBusy(false); }
  }
  const saveDedicated = (event: FormEvent) => {
    event.preventDefault();
    void hookRequest(async () => {
      await api('/api/settings/certificate-expiry/webhook', { method: 'PUT', body: JSON.stringify({ url: dedicatedUrl }) });
      setDedicated(true); setEditingDedicated(false); setDedicatedUrl('');
      return 'Webhook dedicado salvo.';
    }, 'Não foi possível salvar o webhook dedicado.');
  };
  const testHook = () => void hookRequest(async () => (await api<{ message: string }>('/api/settings/certificate-expiry/webhook/test', { method: 'POST' })).message, 'Não foi possível enviar o teste.', 'Enviando payload de teste...');
  const removeDedicated = () => void hookRequest(async () => {
    await api('/api/settings/certificate-expiry/webhook', { method: 'DELETE' });
    setDedicated(false); setEditingDedicated(false); setDedicatedUrl('');
    return 'Webhook dedicado removido. Os avisos voltam a usar o webhook principal.';
  }, 'Não foi possível remover o webhook dedicado.');
  return <section className="settings-card">
    <div className="settings-card-heading"><span className="settings-card-icon connection-icon"><CalendarClock size={19} /></span><div><h2>Avisos de validade AVCB/CLCB</h2><p>Um resumo diário por conta, enviado ao webhook, com os certificados que chegam exatamente aos prazos escolhidos.</p></div></div>
    <small className="field-hint">Última verificação: {lastCheck ? `${lastCheck.localDate} às ${new Intl.DateTimeFormat('pt-BR', { hour: '2-digit', minute: '2-digit', timeZone: lastCheck.timeZone }).format(new Date(lastCheck.checkedAt))} (${lastCheck.timeZone})` : 'ainda não realizada'}</small>
    <form className="settings-form" onSubmit={(event) => void save(event)}>
      <label>Dias restantes para avisar<input value={daysText} onChange={(event) => setDaysText(event.target.value)} placeholder="90, 60, 30" /></label>
      <small className="field-hint">Até 20 números inteiros positivos, sem repetir. Deixe vazio para desativar.</small>
      <label>Horário local<input type="time" required value={time} onChange={(event) => setTime(event.target.value)} /></label>
      <label>Fuso horário<input required value={timeZone} onChange={(event) => setTimeZone(event.target.value)} placeholder="America/Bahia" /></label>
      <label className="preference-toggle"><span><b>Incluir a conta principal</b><small>As contas conectadas entram pelo botão de avisos de validade de cada conta.</small></span><input type="checkbox" role="switch" checked={includePrimary} onChange={(event) => setIncludePrimary(event.target.checked)} /></label>
      {message && <div className="settings-message">{message}</div>}{error && <div className="settings-message error">{error}</div>}
      <div className="settings-actions"><button type="submit" className="button button-teal" disabled={busy}>{busy ? <LoaderCircle size={15} className="spin" /> : <Check size={15} />} Salvar avisos</button></div>
    </form>
    <div className="webhook-integration-body">
      {dedicated && !editingDedicated && <div className="webhook-configured"><span>Um webhook dedicado está configurado. O endereço é ocultado após salvar.</span><div className="settings-actions"><button className="button button-outline" disabled={hookBusy} onClick={testHook}>{hookBusy ? <LoaderCircle size={15} className="spin" /> : <RefreshCw size={15} />} Testar</button><button className="button button-outline" disabled={hookBusy} onClick={() => { setEditingDedicated(true); setHookMessage(''); }}>Editar webhook</button><button className="button button-danger" disabled={hookBusy} onClick={removeDedicated}>Remover</button></div></div>}
      {!dedicated && !editingDedicated && <div className="settings-actions"><button className="button button-outline" disabled={hookBusy} onClick={() => { setEditingDedicated(true); setHookMessage(''); }}><Check size={15} /> Usar webhook dedicado</button><button className="button button-outline" disabled={hookBusy} onClick={testHook}>{hookBusy ? <LoaderCircle size={15} className="spin" /> : <RefreshCw size={15} />} Testar</button></div>}
      {editingDedicated && <form className="settings-form webhook-form" onSubmit={saveDedicated}><label>URL do webhook dedicado<input type="url" inputMode="url" autoComplete="url" maxLength={2048} required placeholder="https://exemplo.com/webhooks/validade" value={dedicatedUrl} onChange={(event) => setDedicatedUrl(event.target.value)} /></label><small className="field-hint">Só os avisos de validade usam este endereço. Sem ele, vale o webhook principal. HTTPS é obrigatório em produção.</small><div className="settings-actions"><button type="submit" className="button button-teal" disabled={hookBusy || !dedicatedUrl.trim()}>{hookBusy ? <LoaderCircle size={15} className="spin" /> : <Check size={15} />} Salvar webhook</button><button type="button" className="button button-outline" disabled={hookBusy} onClick={() => { setEditingDedicated(false); setDedicatedUrl(''); }}>Cancelar</button></div></form>}
      {hookMessage && <div className="settings-message">{hookMessage}</div>}{hookError && <div className="settings-message error">{hookError}</div>}
    </div>
  </section>;
}

function WebhookIntegration() {
  const [configured, setConfigured] = useState(false);
  const [editing, setEditing] = useState(false);
  const [url, setUrl] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  useEffect(() => { api<{ configured: boolean }>('/api/settings/webhook').then((result) => setConfigured(result.configured)).catch((e) => setError(e.message)); }, []);
  async function save(event: FormEvent) {
    event.preventDefault(); setBusy(true); setError(''); setMessage('');
    try {
      const result = await api<{ configured: boolean; delivered: boolean; message: string; deliveryError?: string }>('/api/settings/webhook', { method: 'PUT', body: JSON.stringify({ url }) });
      setConfigured(result.configured); setEditing(false); setUrl('');
      if (result.delivered) setMessage(result.message);
      else setError(`${result.message} ${result.deliveryError || ''}`);
    } catch (e) { setError(e instanceof Error ? e.message : 'Não foi possível salvar o webhook.'); }
    finally { setBusy(false); }
  }
  async function test() {
    setBusy(true); setError(''); setMessage('Enviando payload de teste...');
    try { const result = await api<{ message: string }>('/api/settings/webhook/test', { method: 'POST' }); setMessage(result.message); }
    catch (e) { setError(e instanceof Error ? e.message : 'Não foi possível testar o webhook.'); setMessage(''); }
    finally { setBusy(false); }
  }
  async function remove() {
    setBusy(true); setError(''); setMessage('');
    try { await api('/api/settings/webhook', { method: 'DELETE' }); setConfigured(false); setEditing(false); setUrl(''); setMessage('Webhook removido.'); }
    catch (e) { setError(e instanceof Error ? e.message : 'Não foi possível remover o webhook.'); }
    finally { setBusy(false); }
  }
  return <section className="settings-card">
    <div className="settings-card-heading"><span className="settings-card-icon connection-icon"><Cloud size={19} /></span><div><h2>Integrações</h2><p>Envie mudanças de processos para um webhook da empresa.</p></div><span className={`settings-status ${configured ? 'active' : ''}`}><i /> {configured ? 'Configurado' : 'Opcional'}</span></div>
    <div className="webhook-integration-body">
      <p>Quando uma sincronização registrar uma nova notificação, enviaremos à URL configurada um POST JSON com os dados sincronizados da edificação e do processo antes e depois da mudança, além dos campos alterados. A URL fica criptografada no banco compartilhado da empresa; dados de autenticação do Fênix nunca são enviados.</p>
      {configured && !editing && <div className="webhook-configured"><span>Um webhook está configurado. O endereço é ocultado após salvar.</span><div className="settings-actions"><button className="button button-outline" disabled={busy} onClick={() => void test()}>{busy ? <LoaderCircle size={15} className="spin" /> : <RefreshCw size={15} />} Testar</button><button className="button button-outline" disabled={busy} onClick={() => { setEditing(true); setMessage(''); }}>Editar webhook</button><button className="button button-danger" disabled={busy} onClick={() => void remove()}>Remover</button></div></div>}
      {!configured && !editing && <button className="button button-outline" onClick={() => { setEditing(true); setMessage(''); }}><Check size={15} /> Adicionar Webhook</button>}
      {editing && <form className="settings-form webhook-form" onSubmit={(event) => void save(event)}><label>URL do webhook<input type="url" inputMode="url" autoComplete="url" maxLength={2048} required placeholder="https://exemplo.com/webhooks/fenix" value={url} onChange={(event) => setUrl(event.target.value)} /></label><small className="field-hint">HTTPS é obrigatório em produção. Endereços locais, privados e de metadados são bloqueados. Ao salvar, o painel envia um payload de teste imediatamente.</small><div className="settings-actions"><button type="submit" className="button button-teal" disabled={busy || !url.trim()}>{busy ? <LoaderCircle size={15} className="spin" /> : <Check size={15} />} Salvar webhook</button><button type="button" className="button button-outline" disabled={busy} onClick={() => { setEditing(false); setUrl(''); }}>Cancelar</button></div></form>}
      {message && <div className="settings-message">{message}</div>}{error && <div className="settings-message error">{error}</div>}
    </div>
  </section>;
}

type WebhookDeliveryLog = {
  id: number; eventId: string; event: string; title: string; message: string; buildingName: string;
  processId: string; protocol: string; documents: Array<{ name: string; type: string; availability: string; source: string }>;
  status: 'sending' | 'delivered' | 'failed'; attempts: number; lastHttpStatus: number | null;
  lastError: string; createdAt: string; lastAttemptAt: string | null; deliveredAt: string | null;
  attemptHistory: Array<{ source: string; status: string; httpStatus: number | null; error: string; attemptedAt: string }>;
};
function formatWebhookDate(value: string | null) {
  if (!value || !Number.isFinite(Date.parse(value))) return '—';
  return new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short', timeZone: 'America/Bahia' }).format(new Date(value));
}
function WebhookLogContent({ demo }: { demo: boolean }) {
  const [deliveries, setDeliveries] = useState<WebhookDeliveryLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [resendingId, setResendingId] = useState<number | null>(null);
  const [query, setQuery] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const load = useCallback(async () => {
    setLoading(true);
    try {
      const log = await api<{ deliveries: WebhookDeliveryLog[] }>('/api/webhook/log?limit=200');
      setDeliveries(log.deliveries); setError('');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Não foi possível carregar o log.');
    } finally { setLoading(false); }
  }, []);
  useEffect(() => { void load(); }, [load]);
  async function resend(delivery: WebhookDeliveryLog) {
    setResendingId(delivery.id); setMessage(''); setError('');
    try {
      const result = await api<{ delivered: boolean; message: string; error?: string }>(delivery.event === 'certificate.expiry.digest' ? `/api/certificate-expiry/deliveries/${delivery.id}/resend` : `/api/webhook/log/${delivery.id}/resend`, { method: 'POST' });
      if (result.delivered) setMessage(`${result.message} · ${delivery.protocol || delivery.title}`);
      else setError(`${result.message} ${result.error || ''}`);
      await load();
    } catch (e) { setError(e instanceof Error ? e.message : 'Não foi possível reenviar.'); await load(); }
    finally { setResendingId(null); }
  }
  const normalizedQuery = query.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('pt-BR').trim();
  const visible = deliveries.filter((item) => !normalizedQuery || [item.title, item.message, item.buildingName, item.protocol, ...item.documents.map((doc) => doc.name)].join(' ').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('pt-BR').includes(normalizedQuery));
  return <div className="webhook-log-content">
    <div className="settings-card webhook-log-card"><div className="settings-card-heading"><span className="settings-card-icon"><ListChecks size={19} /></span><div><h2>Log de entregas</h2><p>Consulte os envios do webhook, arquivos associados e histórico de tentativas.</p></div><button className="button button-outline" onClick={() => void load()} disabled={loading}>{loading ? <LoaderCircle size={15} className="spin" /> : <RefreshCw size={15} />} Atualizar</button></div>
    <div className="webhook-log-note"><ShieldCheck size={16} /><span>Os payloads ficam criptografados no banco para permitir reenvio. O Base64 dos documentos não é exibido aqui. O log mantém os 500 envios mais recentes.</span></div>
    {message && <div className="settings-message webhook-log-message">{message}</div>}{error && <div className="settings-message error webhook-log-message">{error}</div>}
    <div className="webhook-log-toolbar"><div><b>{visible.length} {visible.length === 1 ? 'envio' : 'envios'}</b><small> · {deliveries.filter((item) => item.status === 'failed').length} com falha</small></div><label className="webhook-log-search"><Search size={15} /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Buscar processo, edificação ou documento" /></label></div>
      {loading && !deliveries.length ? <div className="webhook-log-empty"><LoaderCircle className="spin" size={18} /> Carregando envios...</div> : !visible.length ? <div className="webhook-log-empty"><ListChecks size={20} /><b>Nenhum envio encontrado</b><span>Os próximos testes e notificações aparecerão aqui.</span></div> : <div className="webhook-log-list">{visible.map((item) => <article className="webhook-log-row" key={item.id}>
        <div className="webhook-log-row-main"><div className="webhook-log-title"><div><b>{item.title || item.event}</b><small>{formatWebhookDate(item.createdAt)} · {item.event}</small></div><span className={`webhook-delivery-status ${item.status}`}><i />{item.status === 'delivered' ? 'Entregue' : item.status === 'sending' ? 'Enviando' : 'Falhou'}{item.lastHttpStatus ? ` · HTTP ${item.lastHttpStatus}` : ''}</span></div>
          <div className="webhook-log-process"><b>{item.buildingName || 'Edificação não identificada'}</b><span>{item.protocol || item.processId || 'Sem protocolo'}</span><p>{item.message}</p></div>
          <div className="webhook-log-documents"><b>Documentos ({item.documents.length})</b>{item.documents.length ? <div>{item.documents.map((doc, index) => <span className={`webhook-document-chip ${doc.availability === 'included' ? 'included' : ''}`} key={`${doc.name}-${index}`} title={`${doc.type} · ${doc.source}`}><FileText size={13} />{doc.name}{doc.availability === 'included' ? ' · Base64' : ' · metadados'}</span>)}</div> : <small>Nenhum documento associado</small>}</div>
          {item.lastError && <p className="webhook-log-error"><CircleAlert size={14} />{item.lastError}</p>}
          <details className="webhook-attempt-details"><summary>{item.attempts} {item.attempts === 1 ? 'tentativa' : 'tentativas'} · ver histórico</summary>{item.attemptHistory.map((attempt, index) => <div key={`${attempt.attemptedAt}-${index}`}><span>{formatWebhookDate(attempt.attemptedAt)} · {attempt.source === 'manual' ? 'reenvio manual' : attempt.source === 'test' ? 'teste' : 'automático'}</span><b>{attempt.status === 'delivered' ? 'Entregue' : 'Falhou'}{attempt.httpStatus ? ` · HTTP ${attempt.httpStatus}` : ''}</b>{attempt.error && <small>{attempt.error}</small>}</div>)}</details>
        </div><div className="webhook-log-row-action"><button className="button button-outline" onClick={() => void resend(item)} disabled={resendingId !== null || demo || (item.event === 'certificate.expiry.digest' && item.status !== 'failed')}>{resendingId === item.id ? <LoaderCircle size={15} className="spin" /> : <RotateCcw size={15} />} Reenviar</button></div>
      </article>)}</div>}
    </div>
  </div>;
}

type FenixConnectionSummary = {
  id: string; label: string; status: 'active' | 'paused' | 'reauth_required' | 'error'; paused: boolean;
  webhookEnabled: boolean; certificateExpiryEnabled: boolean; selectedCount: number; lastSync: string | null; syncStatus: string; syncMessage: string;
};
type FenixConnectionBuilding = { id: string; reference: string; municipality: string; selected: boolean; available: boolean; possibleDuplicates?: string[] };

function connectionStatusLabel(status: FenixConnectionSummary['status']) {
  if (status === 'paused') return 'Pausada';
  if (status === 'reauth_required') return 'Precisa reconectar';
  if (status === 'error') return 'Falha na última consulta';
  return 'Ativa';
}

function FenixConnectionsPanel({ user, revision, onAdd, onManage, onReauthenticate, onChanged }: {
  revision: number;
  user: { demo: boolean }; onAdd: () => void; onManage: (connection: FenixConnectionSummary) => void;
  onReauthenticate: (connection: FenixConnectionSummary) => void; onChanged: () => Promise<void>;
}) {
  const [connections, setConnections] = useState<FenixConnectionSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState('');
  const [syncingId, setSyncingId] = useState('');
  const [editingId, setEditingId] = useState('');
  const [editingLabel, setEditingLabel] = useState('');
  const [confirmRemoveId, setConfirmRemoveId] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  async function load(options?: { silent?: boolean }) {
    if (!options?.silent) setLoading(true);
    try {
      const result = await api<{ connections: FenixConnectionSummary[] }>('/api/fenix-connections');
      setConnections(result.connections); setError('');
    } catch (e) { setError(e instanceof Error ? e.message : 'Não foi possível carregar as conexões.'); }
    finally { if (!options?.silent) setLoading(false); }
  }
  useEffect(() => { void load(); }, [revision]);
  async function update(connection: FenixConnectionSummary, patch: Record<string, unknown>, successMessage: string) {
    setBusyId(connection.id); setMessage(''); setError('');
    try {
      await api(`/api/fenix-connections/${encodeURIComponent(connection.id)}`, { method: 'PATCH', body: JSON.stringify(patch) });
      setMessage(successMessage); await load({ silent: true }); await onChanged();
    } catch (e) { setError(e instanceof Error ? e.message : 'Não foi possível atualizar a conexão.'); }
    finally { setBusyId(''); }
  }
  async function sync(connection: FenixConnectionSummary) {
    setBusyId(connection.id); setSyncingId(connection.id); setMessage(''); setError('');
    try {
      const result = await api<{ syncWarning?: boolean; error?: string; requestsOnly?: boolean; message?: string }>('/api/fenix-connections/' + encodeURIComponent(connection.id) + '/sync', { method: 'POST' });
      setMessage(result.syncWarning ? 'A conexão foi consultada, mas a atualização teve falhas.' : result.message || `Dados de ${connection.label} atualizados.`);
      await load({ silent: true }); await onChanged();
    } catch (e) { setError(e instanceof Error ? e.message : 'Não foi possível atualizar essa conta.'); await load({ silent: true }); }
    finally { setBusyId(''); setSyncingId(''); }
  }
  async function saveLabel(connection: FenixConnectionSummary) {
    if (!editingLabel.trim()) { setError('Informe um nome para a conexão.'); return; }
    await update(connection, { label: editingLabel.trim() }, 'Nome da conexão atualizado.');
    setEditingId('');
  }
  async function remove(connection: FenixConnectionSummary) {
    setBusyId(connection.id); setError(''); setMessage('');
    try {
      const result = await api<{ deletedBuildings: number }>('/api/fenix-connections/' + encodeURIComponent(connection.id), { method: 'DELETE', body: JSON.stringify({ deleteLocalData: true }) });
      setConfirmRemoveId(''); setMessage(`${connection.label} removida. ${result.deletedBuildings} edificações e os dados locais relacionados foram excluídos.`);
      await load({ silent: true }); await onChanged();
    } catch (e) { setError(e instanceof Error ? e.message : 'Não foi possível remover a conexão.'); }
    finally { setBusyId(''); }
  }
  return <section className="settings-card fenix-connections-card">
    <div className="settings-card-heading"><span className="settings-card-icon connection-icon"><Cloud size={19} /></span><div><h2>Contas Fênix acompanhadas</h2><p>Conecte contas de clientes e selecione quais edificações entram no painel.</p></div><button className="button button-teal" onClick={onAdd} disabled={user.demo}><Plus size={15} /> Conta Fênix</button></div>
    {message && <div className="settings-message">{message}</div>}{error && <div className="settings-message error">{error}</div>}
    {loading ? <div className="fenix-connections-loading-wrap">
      <div style={{ marginBottom: 12 }}>
        <WordCarouselLoader
          size="sm"
          prefix="Carregando"
          words={["contas vinculadas", "sessões do Fênix", "clientes monitorados"]}
        />
      </div>
      <div className="fenix-connection-skeletons">
        {Array.from({ length: 2 }, (_, i) => (
          <article className="fenix-connection-item connection-skeleton-card" key={i}>
            <div className="fenix-connection-top">
              <SkeletonBlock width={34} height={34} borderRadius={8} />
              <div style={{ flex: 1, display: 'grid', gap: 6 }}>
                <SkeletonBlock width="40%" height={15} />
                <SkeletonBlock width="65%" height={11} />
              </div>
            </div>
            <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
              <SkeletonBlock width={140} height={32} borderRadius={7} />
              <SkeletonBlock width={90} height={32} borderRadius={7} />
              <SkeletonBlock width={80} height={32} borderRadius={7} />
            </div>
          </article>
        ))}
      </div>
    </div> : connections.length ? <div className="fenix-connection-list">{connections.map((connection) => <article className="fenix-connection-item" key={connection.id}>
      {syncingId === connection.id && (
        <div className="connection-syncing-banner" style={{ marginBottom: 10 }}>
          <WordCarouselLoader
            size="sm"
            prefix="Sincronizando"
          words={["solicitações da conta", "edificações selecionadas", "processos e vistorias"]}
          />
        </div>
      )}
      <div className="fenix-connection-top"><span className="connection-company-icon"><Cloud size={18} /></span><div className="fenix-connection-title"><div><b>{connection.label}</b><span className={`settings-status ${connection.status === 'active' ? 'active' : ''}`}><i />{connectionStatusLabel(connection.status)}</span></div><small>{connection.selectedCount} {connection.selectedCount === 1 ? 'edificação acompanhada' : 'edificações acompanhadas'}{connection.selectedCount ? '' : ' · solicitações da conta continuam sincronizadas'} · última consulta {connection.lastSync ? formatDate(connection.lastSync) : 'ainda não realizada'}</small>{connection.syncMessage && connection.status !== 'active' && <small className="connection-last-error">{connection.syncMessage}</small>}</div></div>
      {editingId === connection.id && <form className="connection-rename-form" onSubmit={(event) => { event.preventDefault(); void saveLabel(connection); }}><label>Nome desta conexão<input value={editingLabel} maxLength={60} onChange={(event) => setEditingLabel(event.target.value)} autoFocus /></label><button className="button button-teal button-sm" disabled={busyId === connection.id}><Check size={14} /> Salvar</button><button className="button button-outline button-sm" type="button" onClick={() => setEditingId('')}>Cancelar</button></form>}
      <div className="fenix-connection-actions"><button className="button button-outline button-sm" onClick={() => onManage(connection)}><Building2 size={14} /> Gerenciar edificações</button>{connection.status === 'reauth_required' && <button className="button button-outline button-sm" onClick={() => onReauthenticate(connection)}><KeyRound size={14} /> Reconectar</button>}<button className="button button-outline button-sm" onClick={() => void sync(connection)} disabled={busyId === connection.id || connection.paused} title={!connection.selectedCount ? 'Atualiza as solicitações da conta; nenhuma edificação está selecionada.' : undefined}>{busyId === connection.id ? <LoaderCircle size={14} className="spin" /> : <RefreshCw size={14} />} Atualizar</button><button className="button button-outline button-sm" onClick={() => void update(connection, { paused: !connection.paused }, connection.paused ? 'Sincronização retomada.' : 'Sincronização pausada.') } disabled={busyId === connection.id}>{connection.paused ? <Play size={14} /> : <Pause size={14} />}{connection.paused ? 'Retomar' : 'Pausar'}</button><button className="button button-outline button-sm" onClick={() => { setEditingId(connection.id); setEditingLabel(connection.label); setError(''); }}><Pencil size={14} /> Renomear</button><button className="button button-danger button-sm" onClick={() => setConfirmRemoveId(confirmRemoveId === connection.id ? '' : connection.id)} disabled={busyId === connection.id}><Trash2 size={14} /> Remover</button></div>
      <label className="preference-toggle"><span><b>Enviar mudanças ao webhook</b><small>Desativado por padrão para novas contas.</small></span><input type="checkbox" role="switch" checked={connection.webhookEnabled} onChange={(event) => void update(connection, { webhookEnabled: event.target.checked }, event.target.checked ? 'Mudanças dessa conta serão enviadas ao webhook.' : 'O webhook foi desativado para essa conta.')} /></label>
      <label className="preference-toggle"><span><b>Enviar avisos de validade AVCB/CLCB</b><small>Desativado por padrão para novas contas.</small></span><input type="checkbox" role="switch" checked={connection.certificateExpiryEnabled} onChange={(event) => void update(connection, { certificateExpiryEnabled: event.target.checked }, event.target.checked ? 'Avisos de validade dessa conta serão enviados ao webhook.' : 'Os avisos de validade foram desativados para essa conta.')} /></label>
      {confirmRemoveId === connection.id && <div className="connection-delete-confirm" role="alert"><b>Excluir conexão e dados locais?</b><p>A sessão, as edificações, processos, históricos, notificações e conversas dessa conta serão apagados do painel. Isso não altera o Fênix.</p><button className="button button-danger button-sm" onClick={() => void remove(connection)} disabled={busyId === connection.id}>{busyId === connection.id ? 'Excluindo…' : 'Excluir conexão e dados'}</button><button className="button button-outline button-sm" onClick={() => setConfirmRemoveId('')}>Cancelar</button></div>}
    </article>)}</div> : <div className="connection-empty"><Cloud size={20} /><b>Nenhuma conta de cliente conectada</b><span>Adicione uma conta Fênix para selecionar edificações de clientes.</span>{user.demo && <small>Entre com uma conta real da empresa para conectar contas adicionais.</small>}</div>}
  </section>;
}

function FenixConnectionModal({ mode, connection, onClose, onSaved }: {
  mode: 'new' | 'manage' | 'reauth' | 'reauth-primary'; connection?: FenixConnectionSummary;
  onClose: () => void; onSaved: (message: string) => void;
}) {
  const [siteKey, setSiteKey] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [captchaToken, setCaptchaToken] = useState('');
  const [step, setStep] = useState<'connect' | 'select'>(mode === 'manage' ? 'select' : 'connect');
  const [pendingId, setPendingId] = useState('');
  const [label, setLabel] = useState(connection?.label || 'Conta Fênix');
  const [buildings, setBuildings] = useState<FenixConnectionBuilding[]>([]);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [query, setQuery] = useState('');
  const [busy, setBusy] = useState(false);
  const [loadingCatalog, setLoadingCatalog] = useState(false);
  const [catalogAvailable, setCatalogAvailable] = useState(true);
  const [error, setError] = useState('');
  const [loginStage, setLoginStage] = useState(-1);
  const [loginCompleted, setLoginCompleted] = useState<number[]>([]);
  const captchaRef = useRef<HCaptcha>(null);
  const emailRef = useRef<HTMLInputElement>(null);
  const title = mode === 'reauth-primary' ? 'Reconectar acesso principal ao Fênix' : mode === 'new' ? 'Conectar conta Fênix' : mode === 'reauth' ? `Reconectar ${connection?.label || 'conta Fênix'}` : `Gerenciar ${connection?.label || 'conta Fênix'}`;
  async function loadExistingCatalog(preserveSelection = false) {
    if (!connection) return;
    setLoadingCatalog(true); setError('');
    try {
      const result = await api<{ buildings: FenixConnectionBuilding[]; catalogAvailable: boolean }>(`/api/fenix-connections/${encodeURIComponent(connection.id)}/buildings`);
      setBuildings(result.buildings);
      setSelectedIds((current) => new Set(result.buildings.filter((item) => preserveSelection ? current.has(item.id) : item.selected).map((item) => item.id)));
      setCatalogAvailable(result.catalogAvailable);
    } catch (e) { setCatalogAvailable(false); setError(e instanceof Error ? e.message : 'Não foi possível carregar as edificações.'); }
    finally { setLoadingCatalog(false); }
  }
  async function loadPendingCatalog(id: string) {
    setLoadingCatalog(true); setCatalogAvailable(true); setError('');
    try {
      const catalog = await api<{ buildings: FenixConnectionBuilding[] }>(`/api/fenix-connections/pending/${encodeURIComponent(id)}/buildings`);
      setBuildings(catalog.buildings.map((item) => ({ ...item, selected: false, available: true })));
      setSelectedIds(new Set());
    } catch (e) {
      setCatalogAvailable(false);
      setError(e instanceof Error ? e.message : 'Não foi possível carregar as edificações dessa conta.');
    } finally { setLoadingCatalog(false); }
  }
  function retryCatalog() {
    if (pendingId) void loadPendingCatalog(pendingId);
    else void loadExistingCatalog(true);
  }
  function restartExpiredLogin() {
    if (pendingId) void api(`/api/fenix-connections/pending/${encodeURIComponent(pendingId)}`, { method: 'DELETE' }).catch(() => undefined);
    setPendingId(''); setStep('connect'); setBuildings([]); setSelectedIds(new Set()); setLabel('Conta Fênix');
    setCatalogAvailable(true); setError(''); setCaptchaToken(''); captchaRef.current?.resetCaptcha();
    window.setTimeout(() => emailRef.current?.focus(), 80);
  }
  useEffect(() => {
    void api<{ hcaptchaSiteKey: string }>('/api/config').then((result) => setSiteKey(result.hcaptchaSiteKey)).catch(() => setError('Não foi possível carregar o hCaptcha.'));
    if (mode === 'manage') void loadExistingCatalog();
    else window.setTimeout(() => emailRef.current?.focus(), 80);
  }, []);
  useEffect(() => {
    const escape = (event: KeyboardEvent) => { if (event.key === 'Escape' && !busy) close(); };
    window.addEventListener('keydown', escape);
    return () => window.removeEventListener('keydown', escape);
  }, [busy, pendingId]);
  useEffect(() => () => { if (pendingId) void api(`/api/fenix-connections/pending/${encodeURIComponent(pendingId)}`, { method: 'DELETE' }).catch(() => undefined); }, [pendingId]);
  function close() {
    if (busy) return;
    if (pendingId) { void api(`/api/fenix-connections/pending/${encodeURIComponent(pendingId)}`, { method: 'DELETE' }).catch(() => undefined); setPendingId(''); }
    onClose();
  }
  async function login(event: FormEvent) {
    event.preventDefault(); setError('');
    if (!captchaToken) { setError('Conclua o hCaptcha para continuar.'); return; }
    setBusy(true); setLoginStage(-1); setLoginCompleted([]);
    let poller: number | undefined;
    try {
      if (mode === 'reauth-primary') {
        const progressId = crypto.randomUUID();
        poller = window.setInterval(() => void api<{ stage: number; completedStages: number[] }>(`/api/auth/login/progress/${progressId}`).then((progress) => {
          setLoginStage((current) => Math.max(current, progress.stage)); setLoginCompleted((current) => [...new Set([...current, ...progress.completedStages])]);
        }).catch(() => undefined), 300);
        await api('/api/fenix-session/reauthenticate', { method: 'POST', body: JSON.stringify({ email, password, hcaptchaToken: captchaToken, progressId }) });
        setPassword(''); setCaptchaToken(''); captchaRef.current?.resetCaptcha();
        onSaved('Acesso principal ao Fênix reconectado com sucesso. Sincronização iniciada.');
        onClose();
        return;
      } else if (mode === 'reauth' && connection) {
        await api(`/api/fenix-connections/${encodeURIComponent(connection.id)}/reauthenticate`, { method: 'POST', body: JSON.stringify({ email, password, hcaptchaToken: captchaToken }) });
        setPassword(''); setCaptchaToken(''); captchaRef.current?.resetCaptcha();
        await loadExistingCatalog(); setStep('select');
      } else {
        const progressId = crypto.randomUUID();
        poller = window.setInterval(() => void api<{ stage: number; completedStages: number[] }>(`/api/auth/login/progress/${progressId}`).then((progress) => {
          setLoginStage((current) => Math.max(current, progress.stage)); setLoginCompleted((current) => [...new Set([...current, ...progress.completedStages])]);
        }).catch(() => undefined), 300);
        const result = await api<{ pendingId: string; accountName?: string }>('/api/fenix-connections/login', { method: 'POST', body: JSON.stringify({ email, password, hcaptchaToken: captchaToken, progressId }) });
        setPendingId(result.pendingId);
        setLabel(result.accountName || 'Conta Fênix'); setLoginStage(6); setLoginCompleted([0, 1, 2, 3, 4, 5, 6]); setStep('select');
        setPassword(''); setCaptchaToken(''); captchaRef.current?.resetCaptcha();
        await loadPendingCatalog(result.pendingId);
      }
      setPassword(''); setCaptchaToken(''); captchaRef.current?.resetCaptcha();
    } catch (e) {
      const message = e instanceof Error ? e.message : 'Não foi possível autenticar essa conta.';
      setError(message); setCaptchaToken(''); captchaRef.current?.resetCaptcha();
      if (mode === 'new' && pendingId) { await api(`/api/fenix-connections/pending/${encodeURIComponent(pendingId)}`, { method: 'DELETE' }).catch(() => undefined); setPendingId(''); }
    } finally { if (poller) window.clearInterval(poller); setBusy(false); }
  }
  async function saveSelection() {
    if (mode === 'new' && !selectedIds.size) { setError('Selecione ao menos uma edificação para acompanhar.'); return; }
    setBusy(true); setError('');
    try {
      if (mode === 'new') {
        const result = await api<{ connection: FenixConnectionSummary; syncWarning: boolean; syncMessage: string }>('/api/fenix-connections', { method: 'POST', body: JSON.stringify({ pendingId, label, selectedBuildingIds: [...selectedIds] }) });
        setPendingId(''); onSaved(result.syncWarning ? `${result.connection.label} foi conectada. A sincronização inicial precisa de nova tentativa: ${result.syncMessage}` : `${selectedIds.size} edificações de ${result.connection.label} agora estão em acompanhamento.`);
      } else if (connection) {
        const result = await api<{ syncWarning: boolean; syncMessage: string }>(`/api/fenix-connections/${encodeURIComponent(connection.id)}/buildings`, { method: 'PUT', body: JSON.stringify({ selectedBuildingIds: [...selectedIds] }) });
        if (label.trim() && label.trim() !== connection.label) await api(`/api/fenix-connections/${encodeURIComponent(connection.id)}`, { method: 'PATCH', body: JSON.stringify({ label: label.trim() }) });
        onSaved(result.syncWarning ? `Seleção salva. A atualização de ${label} teve uma falha: ${result.syncMessage}` : `Seleção de ${label} atualizada: ${selectedIds.size} edificações em acompanhamento.${result.syncMessage ? ` ${result.syncMessage}` : ''}`);
      }
      onClose();
    } catch (e) { setError(e instanceof Error ? e.message : 'Não foi possível salvar as edificações selecionadas.'); }
    finally { setBusy(false); }
  }
  const visibleBuildings = buildings.filter((item) => `${item.reference} ${item.municipality}`.toLocaleLowerCase('pt-BR').includes(query.trim().toLocaleLowerCase('pt-BR')));
  const selectedCount = selectedIds.size;
  const toggleBuilding = (item: FenixConnectionBuilding) => {
    if (!item.available && !selectedIds.has(item.id)) return;
    setSelectedIds((current) => { const next = new Set(current); next.has(item.id) ? next.delete(item.id) : next.add(item.id); return next; });
  };
  return <div className="fenix-modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) close(); }}>
    <section className="fenix-connect-modal" role="dialog" aria-modal="true" aria-labelledby="fenix-connect-title" aria-busy={busy}>
      <header className="fenix-modal-header"><div><span className="section-kicker">{mode === 'reauth-primary' ? 'ACESSO PRINCIPAL · RECONECTAR' : step === 'connect' ? 'PASSO 1 DE 2 · CONECTAR' : 'PASSO 2 DE 2 · SELECIONAR'}</span><h2 id="fenix-connect-title">{title}</h2><p>{mode === 'reauth-primary' ? 'Informe usuário e senha da mesma conta para restabelecer o acesso ao Fênix.' : step === 'connect' ? 'A conta principal do Painel continuará conectada.' : 'Escolha quais edificações essa conta vai acompanhar.'}</p></div><button className="icon-button" aria-label="Fechar" onClick={close} disabled={busy}><X size={19} /></button></header>
      <div className={`fenix-modal-step ${step === 'select' ? 'fenix-step-active' : ''}`} key={step}>
        {step === 'connect' ? <form className="fenix-login-form" onSubmit={(event) => void login(event)}>
          <div className="fenix-modal-notice"><ShieldCheck size={17} /><span>{mode === 'reauth-primary' ? 'Informe as credenciais da sua conta Fênix principal para restabelecer a sessão e continuar consultando processos e documentos.' : 'Use a conta do cliente. Você precisa ter autorização para acompanhar os dados dela.'}</span></div>
          <label>Usuário ou e-mail Fênix<input ref={emailRef} autoComplete="username" value={email} onChange={(event) => setEmail(event.target.value)} required /></label>
          <label>Senha Fênix<input type="password" autoComplete="current-password" value={password} onChange={(event) => setPassword(event.target.value)} required /></label>
          <div className="captcha-wrap fenix-modal-captcha">{siteKey && <HCaptcha ref={captchaRef} sitekey={siteKey} onVerify={setCaptchaToken} onExpire={() => setCaptchaToken('')} onError={() => setError('Não foi possível validar o hCaptcha. Tente novamente.')} />}</div>
          {error && <div className="form-error" role="alert"><CircleAlert size={15} />{error}</div>}
          {busy && <div className="connection-login-progress" aria-live="polite"><LoaderCircle className="spin" size={16} />{loginStage < 0 ? 'Validando acesso com o Fênix…' : loginStage < 4 ? 'Autenticando a conta…' : 'Acesso aprovado; carregando a lista…'}</div>}
          <button className="button button-teal button-wide" type="submit" disabled={busy || !siteKey}>{busy ? <><LoaderCircle size={15} className="spin" /> {mode === 'reauth-primary' ? 'Reconectando…' : 'Conectando…'}</> : <>{mode === 'reauth-primary' ? 'Reconectar conta' : 'Conectar conta'} <ArrowRight size={15} /></>}</button>
          <small className="field-hint">A senha e o token hCaptcha são usados apenas para autenticar. O Painel guarda a sessão criptografada para futuras consultas.</small>
        </form> : <div className="fenix-building-picker">
          <div className="fenix-selection-summary"><div><b>{selectedCount} {selectedCount === 1 ? 'selecionada' : 'selecionadas'}</b><small>{mode === 'new' ? 'Apenas as selecionadas serão adicionadas ao painel.' : 'As desmarcadas deixam as listas ativas e ficam guardadas para reativação.'}</small></div><label className="fenix-connection-label">{mode === 'new' ? 'Nome para identificar esta conta' : 'Nome da conexão'}<input value={label} maxLength={60} onChange={(event) => setLabel(event.target.value)} /></label></div>
          {!catalogAvailable && <div className="settings-message error fenix-catalog-retry" role="alert"><span>{error || (buildings.length ? 'Não foi possível atualizar a lista agora. A última lista salva continua disponível.' : 'Não foi possível carregar a lista desta conta.')}</span>{mode === 'new' && pendingId && error.toLocaleLowerCase('pt-BR').includes('expirou') ? <button className="button button-outline button-sm" type="button" onClick={restartExpiredLogin}>Fazer login novamente</button> : <button className="button button-outline button-sm" type="button" onClick={retryCatalog} disabled={loadingCatalog || (mode === 'new' && !pendingId)}>{loadingCatalog ? <LoaderCircle size={14} className="spin" /> : <RefreshCw size={14} />} Tentar carregar novamente</button>}</div>}
          {loadingCatalog ? (
            <div className="fenix-catalog-loading-wrap">
              <div style={{ marginBottom: 10 }}>
                <WordCarouselLoader
                  size="sm"
                  prefix="Carregando"
                  words={["carteira de edificações", "situação no Fênix CBMBA", "notificações e prazos", "protocolos em andamento"]}
                />
              </div>
              <div className="fenix-building-skeletons" aria-label="Carregando edificações">
                {Array.from({ length: 6 }, (_, index) => <div key={index}><i /><span><b /><small /></span></div>)}
              </div>
            </div>
          ) : buildings.length ? <>
            <label className="fenix-building-search"><Search size={16} /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Buscar edificação ou município" /></label>
            <div className="fenix-building-list">{visibleBuildings.map((item) => {
              const selected = selectedIds.has(item.id);
              return <button type="button" key={item.id} role="checkbox" aria-checked={selected} aria-label={`${item.reference}, ${item.municipality || 'município não informado'}`} className={`fenix-building-option ${selected ? 'selected' : ''} ${!item.available ? 'unavailable' : ''}`} onClick={() => toggleBuilding(item)} disabled={!item.available && !selected}>
                <span className="fenix-building-option-icon"><Building2 size={17} /></span><span className="fenix-building-option-copy"><b>{item.reference}</b><small>{item.municipality || 'Município não informado'}{!item.available ? ' · não retornada na última consulta' : ''}</small>{Boolean(item.possibleDuplicates?.length) && <small className="fenix-building-duplicate">Possível duplicidade: já acompanhada em {item.possibleDuplicates?.join(', ')}</small>}</span><span className={`fenix-switch ${selected ? 'on' : ''}`} aria-hidden="true"><i /></span>
              </button>;
            })}{!visibleBuildings.length && <div className="connection-empty"><Search size={18} />Nenhuma edificação corresponde à busca.</div>}</div>
          </> : !catalogAvailable ? <div className="connection-empty"><Building2 size={20} /><b>Lista temporariamente indisponível</b><span>Você pode tentar novamente sem repetir o login.</span></div> : <div className="connection-empty"><Building2 size={20} /><b>Nenhuma edificação encontrada nessa conta</b><span>O Fênix não retornou edificações disponíveis para acompanhamento.</span><button className="button button-outline button-sm" type="button" onClick={retryCatalog} disabled={loadingCatalog}><RefreshCw size={14} /> Tentar carregar novamente</button></div>}
          {error && catalogAvailable && <div className="settings-message error" role="alert">{error}</div>}
        </div>}
      </div>
      {step === 'select' && <footer className="fenix-modal-footer"><button className="button button-outline" onClick={() => mode === 'new' ? close() : setStep('connect')} disabled={busy}>{mode === 'new' ? 'Cancelar' : mode === 'reauth' ? 'Voltar ao login' : 'Fechar'}</button><span>{selectedCount} {selectedCount === 1 ? 'edificação' : 'edificações'} selecionadas</span><button className="button button-teal" onClick={() => void saveSelection()} disabled={busy || (mode === 'new' && selectedCount === 0)}>{busy ? <><LoaderCircle size={15} className="spin" /> Salvando…</> : <>{mode === 'new' ? 'Acompanhar' : 'Salvar seleção'} {mode === 'new' ? selectedCount : ''} <ArrowRight size={15} /></>}</button></footer>}
      {busy && !(step === 'select' && loadingCatalog) && <div className="fenix-modal-processing" aria-live="polite"><div><LoaderCircle size={30} className="spin" /><b>{step === 'connect' ? 'Conectando à conta Fênix' : 'Salvando acompanhamento'}</b><span>{step === 'connect' ? 'O login não altera sua conta principal.' : 'Aplicando a seleção e preparando a sincronização.'}</span></div></div>}
    </section>
  </div>;
}

const SETTINGS_SECTIONS = [
  { id: 'perfil', title: 'Perfil', summary: 'Dados e contas Fênix', description: 'Consulte o perfil do solicitante e gerencie as contas Fênix vinculadas ao painel.', icon: User },
  { id: 'preferencias', title: 'Preferências', summary: 'Painel, filtros e prazos', description: 'Ajuste a atualização dos dados, o contexto de consulta e as listas do painel.', icon: Settings },
  { id: 'assistente', title: 'Assistente de IA', summary: 'Chave e privacidade', description: 'Configure o acesso à IA e revise como os dados são usados nas respostas.', icon: Sparkles },
  { id: 'integracoes', title: 'Integrações', summary: 'Odoo e webhook', description: 'Gerencie as conexões com o Odoo, o webhook e consulte os registros de entrega.', icon: Cloud }
] as const;

const SETTINGS_ANCHORS = {
  perfil: [
    { id: 'settings-profile-data', label: 'Perfil do solicitante' },
    { id: 'settings-fenix-accounts', label: 'Contas Fênix vinculadas' },
    { id: 'settings-fenix-primary', label: 'Acesso principal ao Fênix' }
  ],
  preferencias: [
    { id: 'settings-preferences-ai-sync', label: 'IA e atualização automática' },
    { id: 'settings-preferences-filters', label: 'Filtros dos menus' },
    { id: 'settings-preferences-renewals', label: 'Renovações' }
  ],
  assistente: [
    { id: 'settings-ai-api-key', label: 'Chave da API' },
    { id: 'settings-ai-model', label: 'Modelo' },
    { id: 'settings-ai-privacy', label: 'Privacidade' }
  ],
  integracoes: [
    { id: 'settings-integration-odoo', label: 'Integração Odoo' },
    { id: 'settings-integration-webhook', label: 'Webhook' },
    { id: 'settings-integration-certificate-expiry', label: 'Avisos de validade' },
    { id: 'settings-integration-webhook-log', label: 'Log de entregas' }
  ]
} as const;

function SettingsAnchorRail({ anchors }: { anchors: readonly { id: string; label: string }[] }) {
  const [visibleIds, setVisibleIds] = useState<Set<string>>(() => new Set());

  useEffect(() => {
    setVisibleIds(new Set());
    const targets = anchors
      .map(({ id }) => document.getElementById(id))
      .filter((target): target is HTMLElement => target instanceof HTMLElement);
    if (!targets.length) return;
    if (!('IntersectionObserver' in window)) {
      setVisibleIds(new Set([targets[0].id]));
      return;
    }

    const topbarHeight = document.querySelector('.topbar')?.getBoundingClientRect().height ?? 62;
    const subnavHeight = document.querySelector('.settings-subnav')?.getBoundingClientRect().height ?? 68;
    const visible = new Set<string>();
    const observer = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (entry.isIntersecting) visible.add((entry.target as HTMLElement).id);
        else visible.delete((entry.target as HTMLElement).id);
      }
      setVisibleIds((current) => {
        if (current.size === visible.size && [...current].every((id) => visible.has(id))) return current;
        return new Set(visible);
      });
    }, { rootMargin: `-${Math.ceil(topbarHeight + subnavHeight + 12)}px 0px -48px 0px`, threshold: 0 });

    targets.forEach((target) => observer.observe(target));
    return () => observer.disconnect();
  }, [anchors]);

  function scrollToAnchor(id: string) {
    const target = document.getElementById(id);
    if (!target) return;
    const behavior = window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth';
    target.scrollIntoView({ behavior, block: 'start' });
  }

  const currentAnchorId = anchors.find((anchor) => visibleIds.has(anchor.id))?.id;
  return <nav className="settings-anchor-rail" aria-label="Atalhos para seções de configuração">
    {anchors.map((anchor) => {
      const isVisible = visibleIds.has(anchor.id);
      return <button key={anchor.id} type="button" className={`settings-anchor-link ${isVisible ? 'is-current' : ''}`} onClick={() => scrollToAnchor(anchor.id)} aria-label={`Ir para ${anchor.label}`} aria-current={anchor.id === currentAnchorId ? 'location' : undefined}>
        <span className="settings-anchor-mark" aria-hidden="true" />
        <span className="settings-anchor-tooltip" aria-hidden="true">{anchor.label}</span>
      </button>;
    })}
  </nav>;
}

const ANCHOR_SECTIONS: Record<string, typeof SETTINGS_SECTIONS[number]['id']> = {
  'settings-profile-data': 'perfil',
  'settings-fenix-primary': 'perfil',
  'settings-fenix-accounts': 'perfil',
  'settings-preferences-ai-sync': 'preferencias',
  'settings-preferences-filters': 'preferencias',
  'settings-preferences-renewals': 'preferencias',
  'settings-ai-api-key': 'assistente',
  'settings-ai-model': 'assistente',
  'settings-ai-privacy': 'assistente',
  'settings-integration-odoo': 'integracoes',
  'settings-integration-webhook': 'integracoes',
  'settings-integration-certificate-expiry': 'integracoes',
  'settings-integration-webhook-log': 'integracoes'
};

function SettingsPage() {
  const location = useLocation();
  const navigate = useNavigate();
  const [configured, setConfigured] = useState(false);
  const [key, setKey] = useState('');
  const [model, setModel] = useState('gpt-6-astra');
  const [message, setMessage] = useState('');
  const [saving, setSaving] = useState(false);
  const [user, setUser] = useState<{ name: string; email: string; demo: boolean } | null>(null);
  const [primaryStatus, setPrimaryStatus] = useState<{ status: 'ok' | 'expired' | 'unknown'; lastError?: string | null } | null>(null);
  const [connectionModal, setConnectionModal] = useState<{ mode: 'new' | 'manage' | 'reauth' | 'reauth-primary'; connection?: FenixConnectionSummary } | null>(null);
  const [connectionRevision, setConnectionRevision] = useState(0);
  const [connectionMessage, setConnectionMessage] = useState('');
  const [profileAccounts, setProfileAccounts] = useState<Array<{ id: string; label: string }>>([]);
  const hashTarget = location.hash ? location.hash.replace('#', '') : '';
  const sectionFromHash = hashTarget ? ANCHOR_SECTIONS[hashTarget] : undefined;
  const requestedSectionValue = new URLSearchParams(location.search).get('secao') || sectionFromHash;
  const requestedSection = requestedSectionValue === 'contas-fenix' ? 'perfil' : requestedSectionValue;
  const activeSection = SETTINGS_SECTIONS.find((section) => section.id === requestedSection)?.id || 'preferencias';
  const selectedSection = SETTINGS_SECTIONS.find((section) => section.id === activeSection)!;

  const loadPrimaryStatus = useCallback(() => {
    void api<{ status: 'ok' | 'expired' | 'unknown'; lastError?: string | null }>('/api/fenix-session/status')
      .then(setPrimaryStatus)
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    loadPrimaryStatus();
  }, [loadPrimaryStatus, connectionRevision]);

  useEffect(() => {
    void api<{ connections: FenixConnectionSummary[] }>('/api/fenix-connections')
      .then(({ connections }) => setProfileAccounts(connections.map(({ id, label }) => ({ id, label }))))
      .catch(() => setProfileAccounts([]));
  }, [connectionRevision]);

  useEffect(() => {
    if (location.hash) {
      const id = location.hash.replace('#', '');
      window.setTimeout(() => {
        const el = document.getElementById(id);
        if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 140);
    }
  }, [location.hash, activeSection]);

  useEffect(() => {
    Promise.all([api<{ configured: boolean; model: string }>('/api/settings/ai'), api<{ user: { name: string; email: string; demo: boolean } }>('/api/auth/me')])
      .then(([ai, me]) => { setConfigured(ai.configured); setModel(ai.model); setUser(me.user); })
      .catch(() => navigate('/entrar'));
  }, [navigate]);
  async function save(event: FormEvent) {
    event.preventDefault(); setSaving(true); setMessage('');
    try { const result = await api<{ configured: boolean; model: string }>('/api/settings/ai', { method: 'PUT', body: JSON.stringify({ apiKey: key, model }) }); setConfigured(result.configured); setModel(result.model); setKey(''); setMessage(result.configured ? 'Configuração salva. A chave foi armazenada criptografada neste computador.' : 'Modelo atualizado. Adicione uma chave para ativar a IA.'); }
    catch (e) { setMessage(e instanceof Error ? e.message : 'Não foi possível salvar.'); }
    finally { setSaving(false); }
  }
  if (!user) return <div className="loading-screen"><LoaderCircle className="spin" size={24} /></div>;
  const isPrimaryExpired = !user.demo && primaryStatus?.status === 'expired';
  const sectionHref = (id: typeof SETTINGS_SECTIONS[number]['id']) => id === 'preferencias' ? '/configuracoes' : `/configuracoes?secao=${id}`;
  return <Shell user={user} active="Configurações"><div className="page-content settings-page">
    <div className="settings-main-column">
      <div className="page-heading"><div><span className="section-kicker">PREFERÊNCIAS DO PAINEL</span><h1>Configurações</h1><p>Ajuste as opções do painel por área.</p></div></div>
      <nav className="settings-subnav" aria-label="Áreas de configuração">
        {SETTINGS_SECTIONS.map((section) => {
          const Icon = section.icon;
          const active = section.id === activeSection;
          return <Link key={section.id} to={sectionHref(section.id)} aria-current={active ? 'page' : undefined}>
            <span className="settings-subnav-icon"><Icon size={17} /></span>
            <span className="settings-subnav-copy"><b>{section.title}</b><small>{section.summary}</small></span>
          </Link>;
        })}
      </nav>
      <div className="settings-section-intro"><h2 id="settings-section-title">{selectedSection.title}</h2><p>{selectedSection.description}</p></div>
      <section className="settings-tab-panel" aria-labelledby="settings-section-title" hidden={activeSection !== 'perfil'}>
        <div className="settings-anchor-target" id="settings-profile-data" data-settings-anchor="Perfil do solicitante"><RequesterProfileWorkspace sourceAccounts={profileAccounts} primaryProfile={{ name: user.name, email: user.email }} /></div>
        <div className="settings-anchor-target" id="settings-fenix-accounts" data-settings-anchor="Contas Fênix vinculadas"><FenixConnectionsPanel user={user} revision={connectionRevision} onAdd={() => setConnectionModal({ mode: 'new' })} onManage={(connection) => setConnectionModal({ mode: 'manage', connection })} onReauthenticate={(connection) => setConnectionModal({ mode: 'reauth', connection })} onChanged={async () => { setConnectionRevision((revision) => revision + 1); }} /></div>
        {connectionMessage && <div className="settings-message">{connectionMessage}</div>}
        <div className="settings-anchor-target" id="settings-fenix-primary" data-settings-anchor="Acesso principal ao Fênix">
          <section className={`settings-card settings-connection ${isPrimaryExpired ? 'settings-connection-expired' : ''}`}>
            <div className="settings-card-heading">
              <span className={`settings-card-icon connection-icon ${isPrimaryExpired ? 'session-expired-icon' : ''}`}><Cloud size={19} /></span>
              <div><h2>Acesso principal ao Fênix</h2><p>Autenticação feita pelo próprio Fênix, usando hCaptcha.</p></div>
              <span className={`settings-status ${user.demo ? '' : isPrimaryExpired ? 'expired' : 'active'}`}><i /> {user.demo ? 'Demonstração' : isPrimaryExpired ? 'Sessão expirada — reconecte' : 'Conectada'}</span>
            </div>
            {isPrimaryExpired && <div className="settings-session-expired-alert" role="alert"><CircleAlert size={16} /><div><b>Sua sessão no Fênix expirou</b><p>{primaryStatus?.lastError || 'O Fênix exige nova autenticação para continuar consultando processos e baixando documentos.'}</p></div></div>}
            {!user.demo && <div className="settings-primary-actions"><button type="button" className={`button ${isPrimaryExpired ? 'button-amber button-reconnect-primary' : 'button-outline button-sm'}`} onClick={() => setConnectionModal({ mode: 'reauth-primary' })}><RefreshCw size={14} /> Reconectar conta Fênix</button></div>}
            <p className="settings-footnote">A senha não é armazenada. Cookies da sessão ficam criptografados localmente; o Fênix pode exigir nova autenticação quando a sessão expirar.</p>
          </section>
        </div>
      </section>
      <section className="settings-tab-panel" aria-labelledby="settings-section-title" hidden={activeSection !== 'preferencias'}>
        <div className="settings-anchor-target" id="settings-preferences-ai-sync" data-settings-anchor="IA e atualização automática"><UserPreferences /></div>
        <div className="settings-anchor-target" id="settings-preferences-filters" data-settings-anchor="Filtros dos menus"><ProcessMenuSettings /></div>
        <div className="settings-anchor-target" id="settings-preferences-renewals" data-settings-anchor="Renovações"><RenewalSettings /></div>
      </section>
      <section className="settings-tab-panel" aria-labelledby="settings-section-title" hidden={activeSection !== 'assistente'}>
        <section className="settings-card"><div className="settings-card-heading"><span className="settings-card-icon"><Sparkles size={19} /></span><div><h2>Assistente de IA</h2><p>Respostas sobre as situações das edificações, com base nos dados consultados.</p></div><span className={`settings-status ${configured ? 'active' : ''}`}><i /> {configured ? 'Configurado' : 'Precisa configurar'}</span></div><form className="settings-form" onSubmit={save}><label id="settings-ai-api-key" data-settings-anchor="Chave da API">Chave da API OpenAI<div className="settings-secret-field"><input type="password" autoComplete="new-password" placeholder={configured ? 'Chave salva · preencha para substituir' : 'sk-...'} value={key} onChange={(e) => setKey(e.target.value)} /><LockKeyhole size={16} /></div></label><small className="field-hint">A chave é criptografada com AES-256-GCM e armazenada apenas no banco local deste computador. Ela não é exibida novamente.</small><label id="settings-ai-model" data-settings-anchor="Modelo">Modelo<input value={model} onChange={(e) => setModel(e.target.value)} placeholder="gpt-6-astra" /></label><div className="settings-data-note" id="settings-ai-privacy" data-settings-anchor="Privacidade"><ShieldCheck size={16} /><span><b>Privacidade antes de cada consulta</b><small>Cada pergunta envia o contexto configurado e as últimas mensagens da sessão. CPF, CNPJ, endereço completo e contatos são removidos do contexto dos processos; o texto digitado por você é enviado para responder à pergunta. A IA não roda em segundo plano.</small></span></div>{message && <div className={`settings-message ${message.startsWith('Não') ? 'error' : ''}`}>{message}</div>}<div className="settings-actions"><button type="submit" className="button button-teal" disabled={saving}>{saving ? <LoaderCircle size={15} className="spin" /> : <Check size={15} />} Salvar configuração</button>{configured && <button type="button" className="button button-danger" onClick={async () => { await api('/api/settings/ai', { method: 'DELETE' }); setConfigured(false); setMessage('Chave removida do banco local.'); }}>Remover chave</button>}</div></form></section>
      </section>
      <section className="settings-tab-panel" aria-labelledby="settings-section-title" hidden={activeSection !== 'integracoes'}>
        <div className="settings-anchor-target" id="settings-integration-odoo" data-settings-anchor="Integração Odoo"><OdooIntegrationSettings /></div>
        <div className="settings-anchor-target" id="settings-integration-webhook" data-settings-anchor="Webhook"><WebhookIntegration /></div>
        <div className="settings-anchor-target" id="settings-integration-certificate-expiry" data-settings-anchor="Avisos de validade"><CertificateExpiryIntegration /></div>
        <div className="settings-anchor-target" id="settings-integration-webhook-log" data-settings-anchor="Log de entregas"><WebhookLogContent demo={user.demo} /></div>
      </section>
    </div>
    <SettingsAnchorRail anchors={SETTINGS_ANCHORS[activeSection]} />
    {connectionModal && <FenixConnectionModal mode={connectionModal.mode} connection={connectionModal.connection} onClose={() => setConnectionModal(null)} onSaved={(savedMessage) => { setConnectionMessage(savedMessage); setConnectionRevision((revision) => revision + 1); loadPrimaryStatus(); setConnectionModal(null); }} />}
  </div></Shell>;
}

function ProtectedScreen({ children }: { children: ReactNode }) {
  const [sessionState, setSessionState] = useState<'checking' | 'valid' | 'expired' | 'unavailable'>('checking');

  useEffect(() => {
    let active = true;
    fetch('/api/auth/me', { credentials: 'same-origin' })
      .then((response) => {
        if (!active) return;
        setSessionState(response.status === 401 ? 'expired' : response.ok ? 'valid' : 'unavailable');
      })
      .catch(() => { if (active) setSessionState('unavailable'); });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (sessionState !== 'valid') return;
    let lastRefreshAt = 0;
    let requestInFlight = false;
    const renewOnActivity = () => {
      const now = Date.now();
      if (requestInFlight || now - lastRefreshAt < 5 * 60_000) return;
      lastRefreshAt = now;
      requestInFlight = true;
      void fetch('/api/auth/session/refresh', { method: 'POST', credentials: 'same-origin' })
        .then((response) => { if (response.status === 401) setSessionState('expired'); })
        .catch(() => undefined)
        .finally(() => { requestInFlight = false; });
    };
    window.addEventListener('pointerdown', renewOnActivity);
    window.addEventListener('keydown', renewOnActivity);
    window.addEventListener('scroll', renewOnActivity, { passive: true });
    return () => {
      window.removeEventListener('pointerdown', renewOnActivity);
      window.removeEventListener('keydown', renewOnActivity);
      window.removeEventListener('scroll', renewOnActivity);
    };
  }, [sessionState]);

  if (sessionState === 'checking') return <div className="loading-screen"><LoaderCircle size={20} className="spin" /> Validando sessão...</div>;
  if (sessionState === 'expired') return <Navigate to="/entrar" replace />;
  return <>{children}</>;
}

function ProtectedDashboard() {
  return <ProtectedScreen><DashboardPage /></ProtectedScreen>;
}

export default function App() {
  return <Routes><Route path="/" element={<Landing />} /><Route path="/entrar" element={<Login />} /><Route path="/painel" element={<ProtectedDashboard />} /><Route path="/configuracoes" element={<ProtectedScreen><SettingsPage /></ProtectedScreen>} /><Route path="/log" element={<Navigate to="/configuracoes?secao=integracoes#settings-integration-webhook-log" replace />} /><Route path="*" element={<Navigate to="/" replace />} /></Routes>;
}
