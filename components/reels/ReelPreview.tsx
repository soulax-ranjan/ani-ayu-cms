'use client';

import type { ReelJob } from '../../lib/reelsApi';

export type LogoPosition = 'top-right' | 'top-left' | 'bottom-left' | 'center';

// Same placement as the API's ffmpeg overlay, as % of the 1080x1920 frame.
const LOGO_STYLE: Record<LogoPosition, React.CSSProperties> = {
    'top-right': { right: '5.6%', top: '7.8%' },
    'top-left': { left: '5.6%', top: '7.8%' },
    'bottom-left': { left: '5.6%', bottom: '21.9%' },
    center: { left: '50%', top: '50%', transform: 'translate(-50%, -50%)' },
};

// `at` matches the progress the API sets when each step starts.
const STEPS = [
    { label: 'Prepare photos', at: 10 },
    { label: 'Animate photos (slowest step)', at: 30 },
    { label: 'Edit the reel', at: 85 },
];

type StepState = 'pending' | 'active' | 'done' | 'skipped' | 'failed';

function stepStates(job: ReelJob): StepState[] {
    return STEPS.map((s, i) => {
        const next = STEPS[i + 1]?.at ?? 100;
        if (job.progress >= next) return 'done';
        if (job.progress >= s.at) return job.status === 'error' ? 'failed' : 'active';
        return 'pending';
    });
}

function StepIcon({ state }: { state: StepState }) {
    if (state === 'done') return <span className="w-5 h-5 rounded-full bg-green-500 text-white text-xs flex items-center justify-center">✓</span>;
    if (state === 'failed') return <span className="w-5 h-5 rounded-full bg-red-500 text-white text-xs flex items-center justify-center">!</span>;
    if (state === 'active') return <span className="w-5 h-5 rounded-full border-2 border-indigo-200 border-t-indigo-600 animate-spin" />;
    return <span className="w-5 h-5 rounded-full border-2 border-gray-200" />;
}

interface ReelPreviewProps {
    job: ReelJob | null;
    /** The job says it is running but has not moved for a long time. */
    stalled?: boolean;
    /** The first chosen photo, shown as a layout preview before the reel exists. */
    photoUrl: string | null;
    logoUrl: string | null;
    logoPosition: LogoPosition;
    logoScale: number;
    onReset: () => void;
    /** Makes a failed reel again from its saved photos and AI clips. */
    onRetry?: () => void;
    retrying?: boolean;
    retryError?: string | null;
}

export default function ReelPreview({ job, stalled = false, photoUrl, logoUrl, logoPosition, logoScale, onReset, onRetry, retrying = false, retryError }: ReelPreviewProps) {
    const reel = job?.status === 'done' ? job.outputs.reel : undefined;
    const states = job ? stepStates(job) : [];
    const savedClips = job?.outputs.aiClips?.length ?? 0;
    const canRetry = job?.status === 'error' && savedClips > 0 && !!onRetry;

    return (
        <div className="space-y-4">
            {/* 9:16 phone frame */}
            <div className="mx-auto bg-gray-900 rounded-3xl overflow-hidden shadow-md3 relative" style={{ aspectRatio: '9 / 16', maxWidth: 340, border: '8px solid #111827' }}>
                {reel ? (
                    <video key={reel} src={reel} className="w-full h-full object-cover" controls autoPlay muted loop playsInline />
                ) : photoUrl ? (
                    <div className="w-full h-full relative overflow-hidden">
                        {/* Same framing as the API: whole photo over a blurred, zoomed copy of itself. */}
                        <img src={photoUrl} alt="" aria-hidden className="absolute inset-0 w-full h-full object-cover" style={{ filter: 'blur(16px) brightness(0.96)', transform: 'scale(1.1)' }} />
                        <img src={photoUrl} alt="First photo" className="relative w-full h-full object-contain" />
                        {logoUrl && (
                            <img src={logoUrl} alt="Logo placement" className="absolute" style={{ ...LOGO_STYLE[logoPosition], width: `${logoScale * 100}%`, opacity: 0.9 }} />
                        )}
                        <span className="absolute left-0 right-0 bottom-3 text-center text-xs text-white" style={{ textShadow: '0 1px 3px rgba(0,0,0,0.6)' }}>Layout preview</span>
                    </div>
                ) : (
                    <div className="w-full h-full flex items-center justify-center p-6 text-center text-sm text-gray-400">
                        Your reel will appear here
                    </div>
                )}
            </div>

            {job && (
                <div className="md-card p-4 space-y-3">
                    {job.status === 'running' && (
                        <>
                            <div className="h-2 bg-gray-100 rounded-full overflow-hidden">
                                <div className="h-full bg-indigo-600 rounded-full transition-all duration-700" style={{ width: `${job.progress}%` }} />
                            </div>
                            {stalled ? (
                                <div className="p-3 bg-yellow-50 border border-yellow-100 text-yellow-800 rounded-xl text-sm space-y-2">
                                    <p>
                                        <strong>This reel seems stuck</strong> at “{job.step}” ({job.progress}%). It has not moved for several minutes,
                                        so the server may have stopped working on it. It stays in Recent reels in case it finishes later.
                                    </p>
                                    <button type="button" onClick={onReset} className="md-btn-outlined w-full text-sm">
                                        Start a new reel
                                    </button>
                                </div>
                            ) : (
                                <p className="text-xs text-gray-500">This usually takes 1–3 minutes. You can leave this page and come back.</p>
                            )}
                        </>
                    )}
                    <ul className="space-y-2">
                        {STEPS.map((s, i) => (
                            <li key={s.label} className={`flex items-center gap-3 text-sm ${states[i] === 'pending' || states[i] === 'skipped' ? 'text-gray-400' : 'text-gray-800'}`}>
                                <StepIcon state={states[i]} />
                                <span className={states[i] === 'skipped' ? 'line-through' : ''}>{s.label}</span>
                            </li>
                        ))}
                    </ul>
                    {job.status === 'error' && (
                        <div className="p-3 bg-red-50 border border-red-100 text-red-700 rounded-xl text-sm">
                            <strong>Reel failed:</strong> {job.error}
                        </div>
                    )}
                    {canRetry && (
                        <div className="p-3 bg-indigo-50 border border-indigo-100 rounded-xl text-sm space-y-2">
                            <p className="text-indigo-900">
                                {savedClips === 1 ? 'The AI clip was saved' : `The ${savedClips} AI clips were saved`}, so you can make this reel again at no AI cost.
                                It uses this reel's photos, with the logo, music and ending currently set in the form.
                            </p>
                            <button type="button" onClick={onRetry} disabled={retrying} className="md-btn-primary w-full text-sm disabled:opacity-50 disabled:cursor-not-allowed">
                                {retrying ? 'Starting…' : savedClips === 1 ? 'Retry with the saved AI clip' : 'Retry with the saved AI clips'}
                            </button>
                            {retryError && <p className="text-red-700 font-semibold">{retryError}</p>}
                        </div>
                    )}
                    {job.status !== 'running' && (
                        <div className="flex gap-2 pt-1">
                            {reel && (
                                <a href={reel} download={`reel-${job.id.slice(0, 8)}.mp4`} target="_blank" rel="noreferrer" className="md-btn-primary flex-1 text-center text-sm">
                                    Download reel
                                </a>
                            )}
                            <button type="button" onClick={onReset} className="md-btn-outlined flex-1 text-sm">
                                {reel ? 'Make another' : 'Start over'}
                            </button>
                        </div>
                    )}
                </div>
            )}

            {job?.outputs.scenes && job.outputs.scenes.length > 0 && (
                <div className="md-card p-4">
                    <h3 className="text-xs font-black text-gray-400 uppercase tracking-widest mb-3">Photos</h3>
                    <div className="grid grid-cols-3 gap-2">
                        {job.outputs.scenes.map((s) => (
                            <a key={s.url} href={s.url} target="_blank" rel="noreferrer" className="block group">
                                <img src={s.url} alt={s.label} className="w-full object-cover rounded-lg border border-gray-100 group-hover:opacity-90" style={{ aspectRatio: '9 / 16' }} />
                                <span className="block text-xs text-gray-500 mt-1 leading-tight">{s.label}</span>
                            </a>
                        ))}
                    </div>
                </div>
            )}

            {job && job.log.length > 0 && (
                <details className="text-xs text-gray-500">
                    <summary className="cursor-pointer select-none">Technical log</summary>
                    <pre className="mt-2 p-3 bg-white border border-gray-100 rounded-xl whitespace-pre-wrap overflow-auto" style={{ maxHeight: 200 }}>
                        {job.log.join('\n')}
                    </pre>
                </details>
            )}
        </div>
    );
}
