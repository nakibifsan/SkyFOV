import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  ArrowLeft,
  ArrowLeftRight,
  ArrowRight,
  Bug,
  Check,
  Coffee,
  Copy,
  CreditCard,
  ExternalLink,
  FileText,
  Lightbulb,
  Lock,
  Mail,
  Phone,
  Send,
  Upload,
  X,
} from 'lucide-react';
import { APP_NAME, CONTACT_INFO } from '../config/app';
import { SPRINGS } from '../motion/tokens';

type FeedbackKind = 'bug' | 'idea';
type DonationFrequency = 'once' | 'monthly';
type DonationCurrency = 'USD' | 'BDT';
type DonationStep = 'amount' | 'pay';
type PaymentGateway = 'supportkori' | 'paypal';
type MobileSection = 'contact' | 'feedback' | 'donate';

interface AttachedFile {
  id: string;
  file: File;
  previewUrl: string | null;
}

interface PayPalSdkApi {
  HostedButtons?: (options: { hostedButtonId: string }) => {
    render: (selector: string) => Promise<void> | void;
  };
  Buttons?: (options: {
    style?: Record<string, string | number>;
    createOrder: (
      data: unknown,
      actions: {
        order: {
          create: (payload: {
            purchase_units: Array<{
              description?: string;
              amount: { currency_code: string; value: string };
            }>;
          }) => Promise<string>;
        };
      }
    ) => Promise<string>;
    onApprove: (
      data: unknown,
      actions: { order: { capture: () => Promise<unknown> } }
    ) => Promise<void>;
    onError?: () => void;
  }) => {
    render: (selector: string) => Promise<void> | void;
  };
}

declare global {
  interface Window {
    paypal?: PayPalSdkApi;
  }
}

interface ContactPageProps {
  onBack: () => void;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function formatMoney(amount: number, currency: DonationCurrency): string {
  if (currency === 'BDT') {
    return `৳${Math.round(amount).toLocaleString('en-US')}`;
  }
  const rounded = Math.round(amount * 100) / 100;
  return `$${Number.isInteger(rounded) ? rounded.toLocaleString('en-US') : rounded.toFixed(2)}`;
}

/**
 * Optional fire-and-forget webhook notifier so the user's personalized webhook
 * monitor can track feedback and donation events when CONTACT_INFO.webhookUrl is configured.
 */
function sendWebhookEvent(event: string, payload: Record<string, unknown>): void {
  const url = CONTACT_INFO.webhookUrl.trim();
  if (!url) return;
  try {
    void fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        app: APP_NAME,
        event,
        timestamp: new Date().toISOString(),
        ...payload,
      }),
    }).catch(() => {
      // Never block user flow if webhook monitor is unreachable
    });
  } catch {
    // Ignore
  }
}

const GithubMark: React.FC<{ size?: number }> = ({ size = 16 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
    <path d="M12 2C6.477 2 2 6.484 2 12.017c0 4.425 2.865 8.18 6.839 9.504.5.092.682-.217.682-.483 0-.237-.008-.868-.013-1.703-2.782.605-3.369-1.343-3.369-1.343-.454-1.158-1.11-1.466-1.11-1.466-.908-.62.069-.608.069-.608 1.003.07 1.53 1.032 1.53 1.032.892 1.53 2.341 1.088 2.91.832.092-.647.35-1.088.636-1.338-2.22-.253-4.555-1.113-4.555-4.951 0-1.093.39-1.988 1.029-2.688-.103-.253-.446-1.272.098-2.65 0 0 .84-.27 2.75 1.026A9.564 9.564 0 0 1 12 6.844a9.59 9.59 0 0 1 2.504.337c1.909-1.296 2.747-1.027 2.747-1.027.546 1.379.202 2.398.1 2.651.64.7 1.028 1.595 1.028 2.688 0 3.848-2.339 4.695-4.566 4.943.359.309.678.92.678 1.855 0 1.338-.012 2.419-.012 2.747 0 .268.18.58.688.482A10.02 10.02 0 0 0 22 12.017C22 6.484 17.522 2 12 2Z" />
  </svg>
);

export const ContactPage: React.FC<ContactPageProps> = ({ onBack }) => {
  const [mobileSection, setMobileSection] = useState<MobileSection>('contact');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // Bug / Idea form state
  const [feedbackKind, setFeedbackKind] = useState<FeedbackKind>('bug');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [attachments, setAttachments] = useState<AttachedFile[]>([]);
  const [isDragging, setIsDragging] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [formSubmitted, setFormSubmitted] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const attachmentsRef = useRef<AttachedFile[]>([]);

  // Donation flow state (2-step checkout matching Pegasi)
  const [donationStep, setDonationStep] = useState<DonationStep>('amount');
  const [mobileDonateView, setMobileDonateView] = useState<'amount' | 'details'>('amount');
  const [isMobileViewport, setIsMobileViewport] = useState(() =>
    typeof window !== 'undefined' ? window.matchMedia('(max-width: 767px)').matches : false
  );
  const [donationFreq, setDonationFreq] = useState<DonationFrequency>('once');
  const [currency, setCurrency] = useState<DonationCurrency>('BDT');
  const [usdToBdtRate, setUsdToBdtRate] = useState<number>(CONTACT_INFO.defaultUsdToBdtRate);
  const [selectedPreset, setSelectedPreset] = useState<number | null>(500);
  const [customAmount, setCustomAmount] = useState('');
  const [donationError, setDonationError] = useState<string | null>(null);

  // Step 2: Optional donor info
  const [donorName, setDonorName] = useState('');
  const [donorEmail, setDonorEmail] = useState('');
  const [donorNote, setDonorNote] = useState('');
  const [donorError, setDonorError] = useState<string | null>(null);

  // Step 2: Payment gateway + inline PayPal SDK
  const [gateway, setGateway] = useState<PaymentGateway>('supportkori');
  const [supportKoriOpened, setSupportKoriOpened] = useState(false);
  const [paypalStatus, setPaypalStatus] = useState<'idle' | 'loading' | 'ready' | 'error' | 'paid'>(
    'idle'
  );

  const activePresets =
    currency === 'USD' ? CONTACT_INFO.donationPresetsUsd : CONTACT_INFO.donationPresetsBdt;

  const activeDonationAmount = (() => {
    const parsed = Number.parseFloat(customAmount);
    if (customAmount.trim() !== '' && Number.isFinite(parsed) && parsed > 0) {
      return parsed;
    }
    return selectedPreset ?? 0;
  })();

  const amountInUsd =
    currency === 'USD' ? activeDonationAmount : activeDonationAmount / usdToBdtRate;
  const amountInBdt =
    currency === 'BDT' ? activeDonationAmount : activeDonationAmount * usdToBdtRate;
  const supportKoriCoffees = Math.max(1, Math.round(amountInBdt / CONTACT_INFO.supportKoriUnitBdt));
  const cleanUsdValue = Math.max(1, Math.round(amountInUsd * 100) / 100).toFixed(2);

  const activePaypalButtonId =
    donationFreq === 'monthly'
      ? CONTACT_INFO.paypalMonthlyButtonId
      : CONTACT_INFO.paypalOnceButtonId;
  const paypalActionUrl =
    donationFreq === 'monthly'
      ? CONTACT_INFO.paypalMonthlyActionUrl
      : CONTACT_INFO.paypalOnceActionUrl;
  const paypalMountId = `skyfov-paypal-inline-${activePaypalButtonId}`;

  useEffect(() => {
    attachmentsRef.current = attachments;
  }, [attachments]);

  useEffect(() => {
    return () => {
      for (const item of attachmentsRef.current) {
        if (item.previewUrl) URL.revokeObjectURL(item.previewUrl);
      }
    };
  }, []);

  useEffect(() => {
    const mq = window.matchMedia('(max-width: 767px)');
    const onChange = (e: MediaQueryListEvent) => setIsMobileViewport(e.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  // Escape returns to SkyFOV workspace
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onBack();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onBack]);

  // Refresh live USD -> BDT rate (falls back silently to defaultUsdToBdtRate if offline)
  useEffect(() => {
    let active = true;
    fetch('https://open.er-api.com/v6/latest/USD')
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { rates?: { BDT?: number } } | null) => {
        const rate = data?.rates?.BDT;
        if (active && typeof rate === 'number' && Number.isFinite(rate) && rate > 50 && rate < 300) {
          setUsdToBdtRate(Math.round(rate * 100) / 100);
        }
      })
      .catch(() => {
        // Keep fallback rate
      });
    return () => {
      active = false;
    };
  }, []);

  // Render PayPal SDK directly INSIDE Step 2
  useEffect(() => {
    if (donationStep !== 'pay' || gateway !== 'paypal') return;

    let cancelled = false;
    const hasRestClient = Boolean(CONTACT_INFO.paypalRestClientId);
    const scriptId = hasRestClient ? 'skyfov-paypal-rest-sdk' : 'skyfov-paypal-hosted-sdk';
    const sdkSrc = hasRestClient
      ? `https://www.paypal.com/sdk/js?client-id=${encodeURIComponent(CONTACT_INFO.paypalRestClientId)}&components=buttons&disable-funding=venmo&currency=USD`
      : CONTACT_INFO.paypalHostedSdkUrl;

    const mountSelector = `#${paypalMountId}`;
    const usdStr = Math.max(1, Math.round(amountInUsd * 100) / 100).toFixed(2);

    const renderWidget = () => {
      if (cancelled) return;
      const host = document.getElementById(paypalMountId);
      if (!host) return;
      host.innerHTML = '';

      try {
        if (hasRestClient && window.paypal?.Buttons) {
          const maybePromise = window.paypal
            .Buttons({
              style: { layout: 'vertical', color: 'black', shape: 'pill', label: 'donate', height: 40 },
              createOrder: (_data, actions) =>
                actions.order.create({
                  purchase_units: [
                    {
                      description: `Support ${APP_NAME}${donorNote.trim() ? `: ${donorNote.trim().slice(0, 80)}` : ''}`,
                      amount: { currency_code: 'USD', value: usdStr },
                    },
                  ],
                }),
              onApprove: async (_data, actions) => {
                await actions.order.capture();
                if (!cancelled) {
                  setPaypalStatus('paid');
                  sendWebhookEvent('donation_paid', {
                    gateway: 'paypal',
                    amountUsd: Number(usdStr),
                    frequency: donationFreq,
                    donorName: donorName.trim() || 'Anonymous',
                    donorEmail: donorEmail.trim() || undefined,
                    note: donorNote.trim() || undefined,
                  });
                }
              },
              onError: () => {
                if (!cancelled) setPaypalStatus('error');
              },
            })
            .render(mountSelector);

          if (maybePromise && typeof (maybePromise as Promise<void>).then === 'function') {
            (maybePromise as Promise<void>)
              .then(() => {
                if (!cancelled) setPaypalStatus('ready');
              })
              .catch(() => {
                if (!cancelled) setPaypalStatus('error');
              });
          } else {
            setPaypalStatus('ready');
          }
          return;
        }

        if (window.paypal?.HostedButtons) {
          const maybePromise = window.paypal
            .HostedButtons({ hostedButtonId: activePaypalButtonId })
            .render(mountSelector);

          if (maybePromise && typeof (maybePromise as Promise<void>).then === 'function') {
            (maybePromise as Promise<void>)
              .then(() => {
                if (!cancelled) setPaypalStatus('ready');
              })
              .catch(() => {
                if (!cancelled) setPaypalStatus('error');
              });
          } else {
            setPaypalStatus('ready');
          }
          return;
        }

        setPaypalStatus('error');
      } catch {
        if (!cancelled) setPaypalStatus('error');
      }
    };

    const existingReady = hasRestClient
      ? Boolean(window.paypal?.Buttons)
      : Boolean(window.paypal?.HostedButtons);

    if (existingReady) {
      const timer = window.setTimeout(renderWidget, 0);
      return () => {
        cancelled = true;
        window.clearTimeout(timer);
      };
    }

    let script = document.getElementById(scriptId) as HTMLScriptElement | null;
    const onLoad = () => renderWidget();
    const onError = () => {
      if (!cancelled) setPaypalStatus('error');
    };

    if (!script) {
      script = document.createElement('script');
      script.id = scriptId;
      script.src = sdkSrc;
      script.crossOrigin = 'anonymous';
      script.async = true;
      document.head.appendChild(script);
    }

    script.addEventListener('load', onLoad);
    script.addEventListener('error', onError);

    return () => {
      cancelled = true;
      script?.removeEventListener('load', onLoad);
      script?.removeEventListener('error', onError);
    };
  }, [donationStep, gateway, activePaypalButtonId, paypalMountId, amountInUsd, donorNote, donationFreq, donorName, donorEmail]);

  const handleCopy = async (key: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      window.setTimeout(() => {
        setCopiedKey((prev) => (prev === key ? null : prev));
      }, 1800);
    } catch {
      // Clipboard API unavailable
    }
  };

  const addFiles = (files: FileList | File[]) => {
    const incoming = Array.from(files);
    if (incoming.length === 0) return;

    setAttachments((prev) => {
      const remainingSlots = Math.max(0, 4 - prev.length);
      const next = incoming.slice(0, remainingSlots).map((file, idx) => ({
        id: `${Date.now()}_${idx}_${file.name}`,
        file,
        previewUrl: file.type.startsWith('image/') ? URL.createObjectURL(file) : null,
      }));
      return [...prev, ...next];
    });
  };

  const removeAttachment = (id: string) => {
    setAttachments((prev) => {
      const target = prev.find((a) => a.id === id);
      if (target?.previewUrl) URL.revokeObjectURL(target.previewUrl);
      return prev.filter((a) => a.id !== id);
    });
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    if (e.dataTransfer.files?.length) {
      addFiles(e.dataTransfer.files);
    }
  };

  const buildReportBody = () => {
    const lines = [
      `Type: ${feedbackKind === 'bug' ? 'Bug Report' : 'Feature Idea'}`,
      `From: ${name.trim() || 'Anonymous'}${email.trim() ? ` <${email.trim()}>` : ''}`,
      '',
      description.trim(),
    ];
    if (attachments.length > 0) {
      lines.push(
        '',
        `Attached files (${attachments.length}): ${attachments.map((a) => a.file.name).join(', ')}`,
        '(Please attach these files to this email before sending.)'
      );
    }
    return lines.join('\n');
  };

  const handleFeedbackSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (!title.trim()) {
      setFormError('Please enter a short title.');
      return;
    }
    if (!description.trim()) {
      setFormError('Please describe the bug or idea.');
      return;
    }
    if (email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setFormError('Please enter a valid email address.');
      return;
    }

    sendWebhookEvent(feedbackKind === 'bug' ? 'bug_report' : 'feature_idea', {
      name: name.trim() || 'Anonymous',
      email: email.trim() || undefined,
      title: title.trim(),
      description: description.trim(),
      attachments: attachments.map((a) => ({ name: a.file.name, size: a.file.size, type: a.file.type })),
    });

    const prefix = feedbackKind === 'bug' ? '[Bug]' : '[Idea]';
    const subject = encodeURIComponent(`${prefix} ${APP_NAME}: ${title.trim()}`);
    const body = encodeURIComponent(buildReportBody());
    window.location.href = `mailto:${CONTACT_INFO.email}?subject=${subject}&body=${body}`;
    setFormSubmitted(true);
  };

  const handleOpenGithubIssue = () => {
    sendWebhookEvent('github_issue_opened', {
      kind: feedbackKind,
      title: title.trim() || 'New feedback',
    });
    const prefix = feedbackKind === 'bug' ? '[Bug]' : '[Idea]';
    const issueTitle = encodeURIComponent(`${prefix} ${title.trim() || 'New feedback'}`);
    const issueBody = encodeURIComponent(buildReportBody());
    const label = feedbackKind === 'bug' ? 'bug' : 'enhancement';
    window.open(
      `${CONTACT_INFO.repoIssuesUrl}?title=${issueTitle}&body=${issueBody}&labels=${label}`,
      '_blank',
      'noopener,noreferrer'
    );
  };

  const handleResetFeedback = () => {
    for (const item of attachments) {
      if (item.previewUrl) URL.revokeObjectURL(item.previewUrl);
    }
    setName('');
    setEmail('');
    setTitle('');
    setDescription('');
    setAttachments([]);
    setFormError(null);
    setFormSubmitted(false);
  };

  const handleToggleCurrency = () => {
    const nextCurrency: DonationCurrency = currency === 'USD' ? 'BDT' : 'USD';
    const nextPresets =
      nextCurrency === 'USD' ? CONTACT_INFO.donationPresetsUsd : CONTACT_INFO.donationPresetsBdt;

    if (customAmount.trim() !== '') {
      const parsed = Number.parseFloat(customAmount);
      if (Number.isFinite(parsed) && parsed > 0) {
        const converted =
          nextCurrency === 'BDT'
            ? Math.round(parsed * usdToBdtRate)
            : Math.max(1, Math.round((parsed / usdToBdtRate) * 100) / 100);
        setCustomAmount(String(converted));
        setSelectedPreset(null);
      }
    } else if (selectedPreset !== null) {
      const oldPresets =
        currency === 'USD' ? CONTACT_INFO.donationPresetsUsd : CONTACT_INFO.donationPresetsBdt;
      const idx = (oldPresets as readonly number[]).indexOf(selectedPreset);
      setSelectedPreset(nextPresets[idx >= 0 ? idx : 2]);
    }

    setCurrency(nextCurrency);
    setDonationError(null);
  };

  const handleProceedToPay = () => {
    setDonationError(null);
    setDonorError(null);
    if (!activeDonationAmount || activeDonationAmount <= 0) {
      setDonationError('Please select or enter a donation amount.');
      return;
    }
    if (isMobileViewport && mobileDonateView === 'amount') {
      setMobileDonateView('details');
      return;
    }
    if (donorEmail.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(donorEmail.trim())) {
      setDonorError('Please enter a valid email address or leave it blank.');
      return;
    }
    setGateway('supportkori');
    setPaypalStatus('loading');
    setDonationStep('pay');
  };

  const openCenteredPopup = (url: string, winName: string) => {
    const w = 520;
    const h = 740;
    const left = Math.max(0, Math.round(window.screenX + (window.outerWidth - w) / 2));
    const top = Math.max(0, Math.round(window.screenY + (window.outerHeight - h) / 2));
    window.open(
      url,
      winName,
      `popup=yes,width=${w},height=${h},left=${left},top=${top},noopener,noreferrer`
    );
  };

  const handleOpenSupportKoriPopup = () => {
    setSupportKoriOpened(true);
    sendWebhookEvent('donation_checkout_opened', {
      gateway: 'supportkori',
      amountBdt: Math.round(amountInBdt),
      amountUsd: Number(cleanUsdValue),
      coffees: supportKoriCoffees,
      frequency: donationFreq,
      donorName: donorName.trim() || 'Anonymous',
      donorEmail: donorEmail.trim() || undefined,
      note: donorNote.trim() || undefined,
    });
    openCenteredPopup(CONTACT_INFO.donationUrl, 'supportkoriPay');
  };

  const stepIndex = donationStep === 'amount' ? 1 : 2;
  const inputCls =
    'w-full rounded-xl border border-[var(--border)] bg-[var(--bg-input)] px-3 py-2 text-[13px] text-[var(--text-main)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--accent)] focus:ring-2 focus:ring-[var(--accent)]/20';

  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: 8 }}
      transition={SPRINGS.expressive}
      className="fixed inset-0 z-[120] flex flex-col bg-[var(--bg-root)] text-[var(--text-main)] overflow-hidden"
      style={{
        paddingTop: 'max(10px, env(safe-area-inset-top))',
        paddingBottom: 'max(10px, env(safe-area-inset-bottom))',
        paddingLeft: 'max(12px, env(safe-area-inset-left))',
        paddingRight: 'max(12px, env(safe-area-inset-right))',
      }}
      aria-label="Contact, Feedback and Support"
    >
      {/* Top Bar */}
      <header className="mb-2.5 flex shrink-0 items-center justify-between gap-2 rounded-2xl border border-[var(--border)] bg-[var(--bg-panel)] px-3 py-2 shadow-sm">
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={onBack}
            className="flex h-9 shrink-0 items-center gap-1.5 rounded-full border border-[var(--border)] bg-[var(--bg-input)] px-3 text-[12.5px] font-semibold text-[var(--text-main)] hover:bg-[var(--border)] cursor-pointer"
          >
            <ArrowLeft className="h-3.5 w-3.5" strokeWidth={2} />
            <span>Back to SkyFOV</span>
          </button>
          <span className="truncate text-[13px] font-semibold text-[var(--text-muted)] hidden sm:inline">
            Contact, Bug Report &amp; Support
          </span>
        </div>
        <button
          type="button"
          onClick={onBack}
          aria-label="Close contact and support"
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[var(--border)] bg-[var(--bg-input)] text-[var(--text-main)] hover:bg-[var(--border)] cursor-pointer"
        >
          <X className="h-4 w-4" strokeWidth={1.9} />
        </button>
      </header>

      {/* Mobile section switcher */}
      <div className="mb-2.5 flex shrink-0 items-center gap-1 rounded-full border border-[var(--border)] bg-[var(--bg-panel)] p-1 md:hidden">
        {([
          { id: 'contact', label: 'Contact' },
          { id: 'feedback', label: 'Bug / Idea' },
          { id: 'donate', label: 'Donate' },
        ] as const).map((tab) => {
          const active = mobileSection === tab.id;
          const isDonate = tab.id === 'donate';
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setMobileSection(tab.id)}
              className={`relative flex flex-1 items-center justify-center gap-1.5 rounded-full py-2 text-[13px] font-semibold transition-colors cursor-pointer ${
                isDonate
                  ? active
                    ? 'bg-[#ffdd00] text-[#111113] shadow-sm'
                    : 'bg-[#ffdd00]/80 text-[#111113]'
                  : active
                    ? 'bg-[var(--accent)] text-white shadow-sm'
                    : 'text-[var(--text-muted)]'
              }`}
            >
              {isDonate && <Coffee className="h-3.5 w-3.5" strokeWidth={2.2} />}
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* 3-Column Desktop Grid / Single-Column Mobile */}
      <div className="grid min-h-0 flex-1 grid-cols-1 gap-2.5 overflow-hidden md:grid-cols-[minmax(260px,0.92fr)_minmax(340px,1.32fr)_minmax(300px,1.05fr)]">
        {/* Column 1: Contact */}
        <section
          className={`${
            mobileSection === 'contact' ? 'flex' : 'hidden'
          } md:flex h-full min-h-0 flex-col overflow-hidden rounded-[22px] border border-[var(--border)] bg-[var(--bg-panel)] shadow-sm`}
          aria-label="Contact details"
        >
          <div className="flex shrink-0 items-center justify-between border-b border-[var(--border)] px-4 py-2.5">
            <span className="text-[12px] font-semibold uppercase tracking-[0.06em] text-[var(--text-muted)]">
              Contact
            </span>
            <span className="rounded-full bg-[var(--accent-soft)] px-2.5 py-0.5 text-[10.5px] font-semibold text-[var(--accent)]">
              Direct
            </span>
          </div>

          <div className="astro-scroll flex flex-1 flex-col justify-between gap-4 overflow-y-auto p-4">
            <div className="space-y-4">
              <div className="space-y-2.5">
                <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-[var(--border)] bg-[var(--bg-card)] shadow-sm">
                  <img src="/favicon.svg" alt={APP_NAME} width={30} height={30} />
                </div>
                <div>
                  <h1 className="text-[21px] font-semibold tracking-tight text-[var(--text-main)]">
                    Get in touch
                  </h1>
                  <p className="mt-1 text-[12.5px] leading-relaxed text-[var(--text-muted)]">
                    Questions, collaborations, or SkyFOV framing feedback? Reach out directly.
                  </p>
                </div>
              </div>

              <div className="space-y-2.5">
                {/* Phone */}
                <div className="flex items-center gap-2 rounded-2xl border border-[var(--border)] bg-[var(--bg-card)] p-2.5 pl-3">
                  <a href={CONTACT_INFO.phoneHref} className="flex min-w-0 flex-1 items-center gap-3">
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--accent-soft)] text-[var(--accent)]">
                      <Phone className="h-4 w-4" strokeWidth={1.8} />
                    </span>
                    <span className="flex min-w-0 flex-col">
                      <span className="text-[10.5px] font-semibold uppercase tracking-[0.04em] text-[var(--text-muted)]">
                        Phone
                      </span>
                      <span className="truncate text-[13px] font-medium text-[var(--text-main)]">
                        {CONTACT_INFO.phoneDisplay}
                      </span>
                    </span>
                  </a>
                  <button
                    type="button"
                    title="Copy phone number"
                    onClick={() => handleCopy('phone', CONTACT_INFO.phoneDisplay)}
                    className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[var(--text-muted)] hover:bg-[var(--bg-input)] cursor-pointer"
                  >
                    {copiedKey === 'phone' ? (
                      <Check className="h-3.5 w-3.5 text-emerald-500" strokeWidth={2.2} />
                    ) : (
                      <Copy className="h-3.5 w-3.5" strokeWidth={1.7} />
                    )}
                  </button>
                </div>

                {/* Email */}
                <div className="flex items-center gap-2 rounded-2xl border border-[var(--border)] bg-[var(--bg-card)] p-2.5 pl-3">
                  <a href={`mailto:${CONTACT_INFO.email}`} className="flex min-w-0 flex-1 items-center gap-3">
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--accent-soft)] text-[var(--accent)]">
                      <Mail className="h-4 w-4" strokeWidth={1.8} />
                    </span>
                    <span className="flex min-w-0 flex-col">
                      <span className="text-[10.5px] font-semibold uppercase tracking-[0.04em] text-[var(--text-muted)]">
                        Email
                      </span>
                      <span className="truncate text-[13px] font-medium text-[var(--text-main)]">
                        {CONTACT_INFO.email}
                      </span>
                    </span>
                  </a>
                  <button
                    type="button"
                    title="Copy email address"
                    onClick={() => handleCopy('email', CONTACT_INFO.email)}
                    className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[var(--text-muted)] hover:bg-[var(--bg-input)] cursor-pointer"
                  >
                    {copiedKey === 'email' ? (
                      <Check className="h-3.5 w-3.5 text-emerald-500" strokeWidth={2.2} />
                    ) : (
                      <Copy className="h-3.5 w-3.5" strokeWidth={1.7} />
                    )}
                  </button>
                </div>

                {/* GitHub */}
                <div className="flex items-center gap-2 rounded-2xl border border-[var(--border)] bg-[var(--bg-card)] p-2.5 pl-3">
                  <a
                    href={CONTACT_INFO.githubUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex min-w-0 flex-1 items-center gap-3"
                  >
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--accent-soft)] text-[var(--accent)]">
                      <GithubMark size={16} />
                    </span>
                    <span className="flex min-w-0 flex-col">
                      <span className="text-[10.5px] font-semibold uppercase tracking-[0.04em] text-[var(--text-muted)]">
                        GitHub
                      </span>
                      <span className="inline-flex items-center gap-1 truncate text-[13px] font-medium text-[var(--text-main)]">
                        {CONTACT_INFO.githubHandle}
                        <ExternalLink className="h-3 w-3 shrink-0 text-[var(--text-muted)]" strokeWidth={1.8} />
                      </span>
                    </span>
                  </a>
                  <button
                    type="button"
                    title="Copy GitHub URL"
                    onClick={() => handleCopy('github', CONTACT_INFO.githubUrl)}
                    className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[var(--text-muted)] hover:bg-[var(--bg-input)] cursor-pointer"
                  >
                    {copiedKey === 'github' ? (
                      <Check className="h-3.5 w-3.5 text-emerald-500" strokeWidth={2.2} />
                    ) : (
                      <Copy className="h-3.5 w-3.5" strokeWidth={1.7} />
                    )}
                  </button>
                </div>

                {/* Mobile quick Donate CTA */}
                <button
                  type="button"
                  onClick={() => setMobileSection('donate')}
                  className="flex md:hidden w-full items-center justify-between gap-2 rounded-2xl border border-black/15 bg-[#ffdd00] px-3 py-2.5 text-left text-[#111113] shadow-sm cursor-pointer"
                >
                  <span className="flex items-center gap-3">
                    <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-black/10">
                      <Coffee className="h-4 w-4" strokeWidth={2.2} />
                    </span>
                    <span className="flex flex-col">
                      <span className="text-[10.5px] font-bold uppercase tracking-[0.04em] text-black/70">
                        Support {APP_NAME}
                      </span>
                      <span className="text-[13.5px] font-bold">Donate</span>
                    </span>
                  </span>
                  <span className="flex h-8 w-8 items-center justify-center rounded-full bg-[#111113] text-[#ffdd00]">
                    <ArrowRight className="h-4 w-4" strokeWidth={2.2} />
                  </span>
                </button>
              </div>
            </div>

            <div className="space-y-2 border-t border-[var(--border)] pt-3">
              <div className="inline-flex items-center gap-2 rounded-full border border-[var(--border)] bg-[var(--bg-card)] px-3 py-1 text-[11px] font-medium text-[var(--text-muted)]">
                <span className="h-2 w-2 rounded-full bg-emerald-500" />
                <span>Private · Client-side Calculations</span>
              </div>
              <p className="text-[11.5px] text-[var(--text-muted)]">
                {APP_NAME} — Built for astrophotographers by Nakib Ifsan.
              </p>
            </div>
          </div>
        </section>

        {/* Column 2: Report Bug or Share Idea */}
        <section
          className={`${
            mobileSection === 'feedback' ? 'flex' : 'hidden'
          } md:flex h-full min-h-0 flex-col overflow-hidden rounded-[22px] border border-[var(--border)] bg-[var(--bg-panel)] shadow-sm`}
          aria-label="Report a bug or share an idea"
        >
          <div className="flex shrink-0 items-center justify-between gap-2 border-b border-[var(--border)] px-4 py-2">
            <span className="text-[12px] font-semibold uppercase tracking-[0.06em] text-[var(--text-muted)]">
              Report Bug or Share Idea
            </span>
            <div className="inline-flex rounded-full border border-[var(--border)] bg-[var(--bg-input)] p-0.5">
              {([
                { id: 'bug', label: 'Bug', Icon: Bug },
                { id: 'idea', label: 'Idea', Icon: Lightbulb },
              ] as const).map(({ id, label, Icon }) => {
                const active = feedbackKind === id;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => {
                      setFeedbackKind(id);
                      setFormSubmitted(false);
                    }}
                    className={`inline-flex items-center gap-1 rounded-full px-3 py-1 text-[11.5px] font-semibold transition-colors cursor-pointer ${
                      active
                        ? 'bg-[var(--bg-panel)] text-[var(--text-main)] shadow-sm'
                        : 'text-[var(--text-muted)]'
                    }`}
                  >
                    <Icon className="h-3 w-3" strokeWidth={1.9} />
                    <span>{label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <form
            onSubmit={handleFeedbackSubmit}
            noValidate
            className="astro-scroll flex flex-1 flex-col gap-3 overflow-y-auto p-4"
          >
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <label className="space-y-1">
                <span className="text-[11px] font-semibold text-[var(--text-muted)]">Name</span>
                <input
                  type="text"
                  className={inputCls}
                  placeholder="Your name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                />
              </label>
              <label className="space-y-1">
                <span className="text-[11px] font-semibold text-[var(--text-muted)]">Email</span>
                <input
                  type="email"
                  className={inputCls}
                  placeholder="you@example.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
              </label>
            </div>

            <label className="space-y-1">
              <span className="text-[11px] font-semibold text-[var(--text-muted)]">Title *</span>
              <input
                type="text"
                className={inputCls}
                placeholder={
                  feedbackKind === 'bug'
                    ? 'e.g. Gyro pointer drifts after lock'
                    : 'e.g. Add comet framing overlay'
                }
                value={title}
                onChange={(e) => {
                  setTitle(e.target.value);
                  if (formError) setFormError(null);
                }}
                required
              />
            </label>

            <label className="flex flex-1 flex-col space-y-1 min-h-[110px]">
              <span className="text-[11px] font-semibold text-[var(--text-muted)]">Description *</span>
              <textarea
                className={`${inputCls} flex-1 min-h-[96px] resize-none`}
                placeholder={
                  feedbackKind === 'bug'
                    ? 'What happened? Include your device, browser/app version, and steps to reproduce…'
                    : `Tell us about the feature you would love to see in ${APP_NAME}…`
                }
                value={description}
                onChange={(e) => {
                  setDescription(e.target.value);
                  if (formError) setFormError(null);
                }}
                required
              />
            </label>

            {/* Screenshot / File Drop Upload */}
            <div className="space-y-1.5">
              <span className="text-[11px] font-semibold text-[var(--text-muted)]">
                Screenshot / File Upload{' '}
                <span className="font-normal opacity-75">(optional, up to 4 files)</span>
              </span>
              <div
                role="button"
                tabIndex={0}
                onClick={() => fileInputRef.current?.click()}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    fileInputRef.current?.click();
                  }
                }}
                onDragOver={(e) => {
                  e.preventDefault();
                  setIsDragging(true);
                }}
                onDragLeave={() => setIsDragging(false)}
                onDrop={handleDrop}
                className={`flex items-center gap-3 rounded-xl border border-dashed px-3.5 py-2.5 transition-colors cursor-pointer ${
                  isDragging
                    ? 'border-[var(--accent)] bg-[var(--accent-soft)]'
                    : 'border-[var(--border-strong)] bg-[var(--bg-input)]/70 hover:border-[var(--accent)]/60'
                }`}
              >
                <input
                  ref={fileInputRef}
                  type="file"
                  multiple
                  accept="image/*,.tif,.tiff,.pdf,.txt,.log,.json"
                  className="hidden"
                  onChange={(e) => {
                    if (e.target.files) addFiles(e.target.files);
                    e.target.value = '';
                  }}
                />
                <Upload className="h-4 w-4 shrink-0 text-[var(--accent)]" strokeWidth={1.8} />
                <div className="flex flex-col text-[12px]">
                  <span className="font-semibold text-[var(--text-main)]">
                    Drop screenshots or files here
                  </span>
                  <span className="text-[11px] text-[var(--text-muted)]">
                    or click to browse · PNG, JPG, TIFF, logs
                  </span>
                </div>
              </div>

              {attachments.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {attachments.map((att) => (
                    <div
                      key={att.id}
                      className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border)] bg-[var(--bg-card)] py-1 pl-1.5 pr-2 text-[11px]"
                    >
                      {att.previewUrl ? (
                        <img
                          src={att.previewUrl}
                          alt={att.file.name}
                          className="h-4 w-4 rounded object-cover"
                        />
                      ) : (
                        <FileText className="h-3.5 w-3.5 text-[var(--text-muted)]" />
                      )}
                      <span className="max-w-[120px] truncate font-medium">{att.file.name}</span>
                      <span className="text-[var(--text-muted)]">{formatBytes(att.file.size)}</span>
                      <button
                        type="button"
                        aria-label={`Remove ${att.file.name}`}
                        onClick={() => removeAttachment(att.id)}
                        className="rounded-full p-0.5 text-[var(--text-muted)] hover:bg-[var(--bg-input)] cursor-pointer"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {formError && (
              <div
                role="alert"
                className="rounded-xl border border-[var(--accent-border)] bg-[var(--accent-soft)] px-3 py-2 text-[12px] font-medium text-[var(--accent)]"
              >
                {formError}
              </div>
            )}

            {formSubmitted && (
              <div
                role="status"
                className="flex items-center justify-between gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-[12px] text-emerald-600 dark:text-emerald-400"
              >
                <span>
                  Draft opened in your email client
                  {attachments.length > 0 ? ' — remember to attach your selected file(s).' : '.'}
                </span>
                <button
                  type="button"
                  onClick={handleResetFeedback}
                  className="shrink-0 font-semibold underline cursor-pointer"
                >
                  Clear
                </button>
              </div>
            )}

            <div className="mt-auto flex flex-wrap gap-2 pt-1">
              <button
                type="submit"
                className="inline-flex h-10 flex-1 items-center justify-center gap-2 rounded-full bg-[var(--accent)] px-4 text-[13px] font-semibold text-white shadow-sm hover:brightness-105 cursor-pointer"
              >
                <Send className="h-3.5 w-3.5" strokeWidth={1.9} />
                <span>{feedbackKind === 'bug' ? 'Send Bug Report' : 'Submit Idea'}</span>
              </button>
              <button
                type="button"
                title="Open directly as a GitHub Issue"
                onClick={handleOpenGithubIssue}
                className="inline-flex h-10 items-center justify-center gap-1.5 rounded-full border border-[var(--border-strong)] bg-[var(--bg-card)] px-4 text-[12.5px] font-semibold text-[var(--text-main)] hover:bg-[var(--bg-input)] cursor-pointer"
              >
                <GithubMark size={14} />
                <span>GitHub Issue</span>
              </button>
            </div>
          </form>
        </section>

        {/* Column 3: 2-Step Donate Card */}
        <section
          className={`${
            mobileSection === 'donate' ? 'flex' : 'hidden'
          } md:flex h-full min-h-0 flex-col overflow-hidden rounded-[22px] border border-[var(--border)] bg-[var(--bg-panel)] shadow-sm`}
          aria-label={`Donate to support ${APP_NAME}`}
        >
          <div className="flex shrink-0 items-center justify-between gap-2 border-b border-[var(--border)] px-4 py-2.5">
            <span className="text-[12px] font-semibold uppercase tracking-[0.06em] text-[var(--text-muted)]">
              Donate
            </span>
            <div className="flex items-center gap-1.5" aria-label={`Step ${stepIndex} of 2`}>
              {[
                { idx: 1, key: 'amount' as const, label: 'Amount' },
                { idx: 2, key: 'pay' as const, label: 'Pay' },
              ].map((s) => (
                <button
                  key={s.key}
                  type="button"
                  disabled={s.idx > stepIndex}
                  onClick={() => {
                    if (s.idx < stepIndex) setDonationStep(s.key);
                  }}
                  className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10.5px] font-semibold ${
                    stepIndex === s.idx
                      ? 'bg-[var(--accent)] text-white'
                      : stepIndex > s.idx
                        ? 'bg-[var(--accent-soft)] text-[var(--accent)] cursor-pointer'
                        : 'bg-[var(--bg-input)] text-[var(--text-muted)]'
                  }`}
                >
                  <span>{s.idx}</span>
                  <span>{s.label}</span>
                </button>
              ))}
            </div>
          </div>

          <AnimatePresence mode="wait" initial={false}>
            {donationStep === 'amount' ? (
              <motion.div
                key="donate-step-amount"
                initial={{ opacity: 0, x: -10 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -10 }}
                transition={{ duration: 0.16 }}
                className="flex min-h-0 flex-1 flex-col justify-between overflow-hidden"
              >
                <div className="astro-scroll flex-1 space-y-3 overflow-y-auto p-4">
                  {(!isMobileViewport || mobileDonateView === 'amount') && (
                    <div className="space-y-3">
                      <div>
                        <h2 className="text-[18px] font-semibold tracking-tight text-[var(--text-main)]">
                          Support {APP_NAME}. Watch it grow.
                        </h2>
                        <p className="mt-1 text-[12px] leading-relaxed text-[var(--text-muted)]">
                          {APP_NAME} is free and open. Every contribution supports new gear
                          profiles, sky surveys, and mobile app development.
                        </p>
                      </div>

                      <div className="flex items-center justify-between gap-2">
                        <div className="inline-flex rounded-full border border-[var(--border)] bg-[var(--bg-input)] p-0.5">
                          {(['once', 'monthly'] as const).map((freq) => {
                            const active = donationFreq === freq;
                            return (
                              <button
                                key={freq}
                                type="button"
                                onClick={() => setDonationFreq(freq)}
                                className={`rounded-full px-3 py-1 text-[11.5px] font-semibold transition-colors cursor-pointer ${
                                  active
                                    ? 'bg-[var(--bg-panel)] text-[var(--text-main)] shadow-sm'
                                    : 'text-[var(--text-muted)]'
                                }`}
                              >
                                {freq === 'once' ? 'Give once' : 'Give monthly'}
                              </button>
                            );
                          })}
                        </div>

                        <button
                          type="button"
                          onClick={handleToggleCurrency}
                          title={`Switch between BDT (৳) and USD ($) · 1 USD ≈ ৳${usdToBdtRate}`}
                          className="inline-flex items-center gap-1 rounded-full border border-[var(--border)] bg-[var(--bg-card)] px-2.5 py-1 text-[11.5px] font-semibold text-[var(--text-main)] hover:bg-[var(--bg-input)] cursor-pointer"
                        >
                          <ArrowLeftRight className="h-3 w-3" strokeWidth={2} />
                          <span>{currency === 'BDT' ? '৳ BDT' : '$ USD'}</span>
                        </button>
                      </div>

                      <div className="flex items-center justify-between rounded-2xl border border-[var(--border)] bg-[var(--bg-input)]/70 px-3.5 py-2.5">
                        <div className="flex flex-col">
                          <span className="text-[10.5px] font-semibold uppercase tracking-[0.04em] text-[var(--text-muted)]">
                            Your generous support
                          </span>
                          <span className="font-mono-tabular text-[22px] font-bold text-[var(--text-main)]">
                            {activeDonationAmount > 0
                              ? formatMoney(activeDonationAmount, currency)
                              : currency === 'BDT'
                                ? '৳0'
                                : '$0'}
                          </span>
                        </div>
                        {activeDonationAmount > 0 && (
                          <div className="flex flex-col items-end gap-0.5 text-right">
                            <span className="rounded-full bg-[var(--bg-panel)] px-2 py-0.5 font-mono-tabular text-[11px] font-semibold text-[var(--text-main)]">
                              ≈{' '}
                              {currency === 'BDT'
                                ? formatMoney(amountInUsd, 'USD')
                                : formatMoney(amountInBdt, 'BDT')}
                            </span>
                            <span className="text-[10.5px] text-[var(--text-muted)]">
                              {supportKoriCoffees}× ৳100 on SupportKori
                            </span>
                          </div>
                        )}
                      </div>

                      <div className="grid grid-cols-3 gap-2">
                        {activePresets.map((amount) => {
                          const isSelected = selectedPreset === amount && customAmount.trim() === '';
                          return (
                            <button
                              key={amount}
                              type="button"
                              onClick={() => {
                                setSelectedPreset(amount);
                                setCustomAmount('');
                                setDonationError(null);
                                if (isMobileViewport) setMobileDonateView('details');
                              }}
                              className={`rounded-xl border py-2.5 font-mono-tabular text-[13px] font-semibold transition-colors cursor-pointer ${
                                isSelected
                                  ? 'border-[var(--accent)] bg-[var(--accent)] text-white shadow-sm'
                                  : 'border-[var(--border)] bg-[var(--bg-card)] text-[var(--text-main)] hover:border-[var(--border-strong)]'
                              }`}
                            >
                              {formatMoney(amount, currency)}
                            </button>
                          );
                        })}
                      </div>

                      <label className="flex items-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--bg-input)] px-3 py-2">
                        <span className="font-mono-tabular text-[13px] font-bold text-[var(--text-muted)]">
                          {currency === 'BDT' ? '৳' : '$'}
                        </span>
                        <input
                          type="number"
                          min="1"
                          step="any"
                          inputMode="decimal"
                          className="w-full bg-transparent text-[13px] text-[var(--text-main)] placeholder:text-[var(--text-muted)] focus:outline-none"
                          placeholder={`Enter custom amount in ${currency}`}
                          value={customAmount}
                          onChange={(e) => {
                            setCustomAmount(e.target.value);
                            if (e.target.value.trim() !== '') setSelectedPreset(null);
                            if (donationError) setDonationError(null);
                          }}
                        />
                        <span className="text-[11px] font-semibold text-[var(--text-muted)]">
                          {currency}
                        </span>
                      </label>
                    </div>
                  )}

                  {(!isMobileViewport || mobileDonateView === 'details') && (
                    <div className="space-y-2 border-t border-[var(--border)] pt-3">
                      {isMobileViewport && (
                        <div className="flex items-center justify-between">
                          <button
                            type="button"
                            onClick={() => setMobileDonateView('amount')}
                            className="inline-flex items-center gap-1 text-[12px] font-semibold text-[var(--accent)] cursor-pointer"
                          >
                            <ArrowLeft className="h-3.5 w-3.5" />
                            <span>Change amount</span>
                          </button>
                          <span className="font-mono-tabular text-[11px] font-semibold text-[var(--text-muted)]">
                            {formatMoney(activeDonationAmount, currency)} ·{' '}
                            {donationFreq === 'monthly' ? 'Monthly' : 'One-time'}
                          </span>
                        </div>
                      )}
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="font-semibold text-[var(--text-muted)]">
                          Your details <span className="font-normal opacity-75">(optional)</span>
                        </span>
                        <span className="font-mono-tabular text-[var(--text-muted)]">
                          1 USD ≈ ৳{usdToBdtRate}
                        </span>
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <input
                          type="text"
                          className={inputCls}
                          placeholder="Name or @handle"
                          value={donorName}
                          onChange={(e) => setDonorName(e.target.value)}
                        />
                        <input
                          type="email"
                          className={inputCls}
                          placeholder="Email (optional)"
                          value={donorEmail}
                          onChange={(e) => {
                            setDonorEmail(e.target.value);
                            if (donorError) setDonorError(null);
                          }}
                        />
                      </div>
                      <textarea
                        rows={2}
                        className={`${inputCls} resize-none`}
                        placeholder={`Short message — Say something nice about ${APP_NAME} (optional)`}
                        value={donorNote}
                        onChange={(e) => setDonorNote(e.target.value)}
                      />
                    </div>
                  )}

                  {(donationError || donorError) && (
                    <div
                      role="alert"
                      className="rounded-xl border border-[var(--accent-border)] bg-[var(--accent-soft)] px-3 py-2 text-[12px] font-medium text-[var(--accent)]"
                    >
                      {donationError || donorError}
                    </div>
                  )}
                </div>

                <div className="shrink-0 space-y-2 border-t border-[var(--border)] p-3.5">
                  <button
                    type="button"
                    onClick={handleProceedToPay}
                    className="flex h-11 w-full items-center justify-between rounded-full bg-[#ffdd00] px-5 text-[13.5px] font-bold text-[#111113] shadow-sm hover:brightness-95 cursor-pointer"
                  >
                    <span>
                      {isMobileViewport && mobileDonateView === 'amount'
                        ? `Continue with ${
                            activeDonationAmount > 0
                              ? formatMoney(activeDonationAmount, currency)
                              : 'amount'
                          }`
                        : `Donate ${
                            activeDonationAmount > 0
                              ? formatMoney(activeDonationAmount, currency)
                              : 'now'
                          }`}
                    </span>
                    <span className="flex h-7 w-7 items-center justify-center rounded-full bg-[#111113] text-[#ffdd00]">
                      <ArrowRight className="h-3.5 w-3.5" strokeWidth={2.3} />
                    </span>
                  </button>
                  <div className="flex items-center justify-center gap-2 text-[10.5px] text-[var(--text-muted)]">
                    <span className="inline-flex items-center gap-1 font-semibold">
                      <Coffee className="h-3 w-3" /> SupportKori
                    </span>
                    <span>·</span>
                    <span>PayPal</span>
                    <span>·</span>
                    <span>bKash / Nagad / Cards</span>
                  </div>
                </div>
              </motion.div>
            ) : (
              <motion.div
                key="donate-step-pay"
                initial={{ opacity: 0, x: 14 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: 14 }}
                transition={{ duration: 0.16 }}
                className="flex min-h-0 flex-1 flex-col justify-between overflow-hidden"
              >
                <div className="astro-scroll flex-1 space-y-3 overflow-y-auto p-4">
                  <div className="flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => setDonationStep('amount')}
                      className="inline-flex items-center gap-1 text-[12px] font-semibold text-[var(--text-muted)] hover:text-[var(--text-main)] cursor-pointer"
                    >
                      <ArrowLeft className="h-3.5 w-3.5" />
                      <span>Amount &amp; Details</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleToggleCurrency}
                      className="inline-flex items-center gap-1 rounded-full border border-[var(--border)] bg-[var(--bg-input)] px-2 py-0.5 font-mono-tabular text-[10.5px] font-semibold cursor-pointer"
                    >
                      <ArrowLeftRight className="h-2.5 w-2.5" />
                      <span>
                        {formatMoney(activeDonationAmount, currency)} ·{' '}
                        {currency === 'BDT'
                          ? formatMoney(amountInUsd, 'USD')
                          : formatMoney(amountInBdt, 'BDT')}
                      </span>
                    </button>
                  </div>

                  <div className="grid grid-cols-2 gap-1 rounded-full border border-[var(--border)] bg-[var(--bg-input)] p-0.5">
                    {([
                      { id: 'supportkori', label: 'SupportKori', Icon: Coffee },
                      { id: 'paypal', label: 'PayPal', Icon: CreditCard },
                    ] as const).map(({ id, label, Icon }) => {
                      const active = gateway === id;
                      return (
                        <button
                          key={id}
                          type="button"
                          onClick={() => {
                            setGateway(id);
                            if (id === 'paypal') setPaypalStatus('loading');
                          }}
                          className={`inline-flex items-center justify-center gap-1.5 rounded-full py-1.5 text-[12px] font-semibold cursor-pointer ${
                            active
                              ? 'bg-[var(--bg-panel)] text-[var(--text-main)] shadow-sm'
                              : 'text-[var(--text-muted)]'
                          }`}
                        >
                          <Icon className="h-3.5 w-3.5" />
                          <span>{label}</span>
                        </button>
                      );
                    })}
                  </div>

                  {gateway === 'supportkori' ? (
                    <div className="space-y-3">
                      <div className="flex items-center justify-between rounded-2xl border border-[var(--border)] bg-[var(--bg-input)]/70 px-3.5 py-2.5">
                        <div className="flex flex-col">
                          <span className="text-[10.5px] font-semibold uppercase tracking-[0.04em] text-[var(--text-muted)]">
                            Total via SupportKori
                          </span>
                          <span className="font-mono-tabular text-[22px] font-bold">
                            {formatMoney(amountInBdt, 'BDT')}
                          </span>
                        </div>
                        <div className="flex flex-col items-end text-right">
                          <span className="font-mono-tabular text-[11px] font-semibold">
                            ≈ {formatMoney(amountInUsd, 'USD')}
                          </span>
                          <span className="text-[10.5px] text-[var(--text-muted)]">
                            {supportKoriCoffees}× ৳100 coffees
                          </span>
                        </div>
                      </div>

                      <div className="divide-y divide-[var(--border)] rounded-2xl border border-[var(--border)] bg-[var(--bg-card)] px-3 text-[12px]">
                        <div className="flex justify-between py-2">
                          <span className="text-[var(--text-muted)]">Supporter</span>
                          <span className="font-semibold">{donorName.trim() || 'Anonymous'}</span>
                        </div>
                        {donorEmail.trim() && (
                          <div className="flex justify-between py-2">
                            <span className="text-[var(--text-muted)]">Email</span>
                            <span className="font-semibold">{donorEmail.trim()}</span>
                          </div>
                        )}
                        <div className="flex justify-between py-2">
                          <span className="text-[var(--text-muted)]">Methods</span>
                          <span className="font-semibold">bKash · Nagad · Cards</span>
                        </div>
                        <div className="flex justify-between py-2">
                          <span className="text-[var(--text-muted)]">Recipient</span>
                          <span className="font-semibold">supportkori.com/nakibifsan</span>
                        </div>
                      </div>

                      <div className="space-y-2 rounded-2xl border border-[var(--border)] bg-[var(--bg-input)]/50 p-3 text-[12px]">
                        <div className="font-semibold text-[var(--text-main)]">
                          {supportKoriOpened
                            ? 'SupportKori checkout opened in popup'
                            : 'How it works'}
                        </div>
                        <ol className="list-decimal space-y-1 pl-4 text-[var(--text-muted)]">
                          <li>
                            Click <strong>Pay {formatMoney(amountInBdt, 'BDT')} with SupportKori</strong> below.
                          </li>
                          <li>
                            Select <strong>{supportKoriCoffees}×</strong> coffee (৳100 each) and pay via bKash, Nagad, or Card.
                          </li>
                        </ol>
                        {(donorName.trim() || donorEmail.trim() || donorNote.trim()) && (
                          <div className="flex flex-wrap items-center gap-1.5 pt-1">
                            <span className="text-[11px] text-[var(--text-muted)]">Copy:</span>
                            {donorName.trim() && (
                              <button
                                type="button"
                                onClick={() => handleCopy('sk-name', donorName.trim())}
                                className="inline-flex items-center gap-1 rounded-full border border-[var(--border)] bg-[var(--bg-panel)] px-2.5 py-0.5 text-[11px] cursor-pointer"
                              >
                                {copiedKey === 'sk-name' ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                                <span>{donorName.trim()}</span>
                              </button>
                            )}
                            {donorEmail.trim() && (
                              <button
                                type="button"
                                onClick={() => handleCopy('sk-email', donorEmail.trim())}
                                className="inline-flex items-center gap-1 rounded-full border border-[var(--border)] bg-[var(--bg-panel)] px-2.5 py-0.5 text-[11px] cursor-pointer"
                              >
                                {copiedKey === 'sk-email' ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                                <span>{donorEmail.trim()}</span>
                              </button>
                            )}
                            {donorNote.trim() && (
                              <button
                                type="button"
                                onClick={() => handleCopy('sk-note', donorNote.trim())}
                                className="inline-flex items-center gap-1 rounded-full border border-[var(--border)] bg-[var(--bg-panel)] px-2.5 py-0.5 text-[11px] cursor-pointer"
                              >
                                {copiedKey === 'sk-note' ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                                <span>Note</span>
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-3">
                      <div className="flex items-center justify-between rounded-2xl border border-[var(--border)] bg-[var(--bg-input)]/70 px-3.5 py-2.5">
                        <div>
                          <div className="font-mono-tabular text-[16px] font-bold">
                            {formatMoney(amountInUsd, 'USD')} USD
                          </div>
                          <div className="text-[11px] text-[var(--text-muted)]">
                            {CONTACT_INFO.paypalRestClientId
                              ? 'Exact amount applied automatically'
                              : `Enter ${cleanUsdValue} in the PayPal amount field below`}
                          </div>
                        </div>
                        <button
                          type="button"
                          title="Copy USD amount"
                          onClick={() => handleCopy('pp-usd', cleanUsdValue)}
                          className="flex h-8 w-8 items-center justify-center rounded-full border border-[var(--border)] bg-[var(--bg-panel)] cursor-pointer"
                        >
                          {copiedKey === 'pp-usd' ? (
                            <Check className="h-3.5 w-3.5 text-emerald-500" />
                          ) : (
                            <Copy className="h-3.5 w-3.5" />
                          )}
                        </button>
                      </div>

                      {paypalStatus === 'paid' ? (
                        <div className="flex flex-col items-center gap-1.5 rounded-2xl border border-emerald-500/30 bg-emerald-500/10 p-4 text-center">
                          <Check className="h-6 w-6 text-emerald-500" strokeWidth={2.2} />
                          <strong className="text-[14px]">Thank you for supporting {APP_NAME}!</strong>
                          <span className="text-[12px] text-[var(--text-muted)]">
                            Your PayPal donation of {formatMoney(amountInUsd, 'USD')} is complete.
                          </span>
                        </div>
                      ) : (
                        <div className="rounded-2xl border border-[var(--border)] bg-[var(--bg-card)] p-3">
                          {paypalStatus === 'loading' && (
                            <div className="py-4 text-center text-[12px] text-[var(--text-muted)]">
                              Loading inline PayPal…
                            </div>
                          )}
                          <div id={paypalMountId} />
                          {paypalStatus === 'error' && (
                            <form action={paypalActionUrl} method="post" target="_blank">
                              <button
                                type="submit"
                                className="flex h-10 w-full items-center justify-center gap-2 rounded-full bg-[var(--accent)] text-[13px] font-semibold text-white cursor-pointer"
                              >
                                <span>Pay {formatMoney(amountInUsd, 'USD')} with PayPal</span>
                                <ArrowRight className="h-4 w-4" />
                              </button>
                            </form>
                          )}
                        </div>
                      )}

                      <a
                        href={paypalActionUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex h-9 w-full items-center justify-center gap-1.5 rounded-full border border-[var(--border)] bg-[var(--bg-card)] text-[12px] font-semibold text-[var(--text-main)] hover:bg-[var(--bg-input)]"
                      >
                        <span>Open PayPal Checkout Link</span>
                        <ExternalLink className="h-3 w-3" />
                      </a>
                    </div>
                  )}
                </div>

                <div className="shrink-0 space-y-2 border-t border-[var(--border)] p-3.5">
                  {gateway === 'supportkori' && (
                    <button
                      type="button"
                      onClick={handleOpenSupportKoriPopup}
                      className="flex h-11 w-full items-center justify-between rounded-full bg-[#ffdd00] px-5 text-[13.5px] font-bold text-[#111113] shadow-sm hover:brightness-95 cursor-pointer"
                    >
                      <span>Pay {formatMoney(amountInBdt, 'BDT')} with SupportKori</span>
                      <span className="flex h-7 w-7 items-center justify-center rounded-full bg-[#111113] text-[#ffdd00]">
                        <ArrowRight className="h-3.5 w-3.5" strokeWidth={2.3} />
                      </span>
                    </button>
                  )}
                  <div className="flex items-center justify-center gap-1.5 text-[10.5px] text-[var(--text-muted)]">
                    <Lock className="h-3 w-3" />
                    <span>256-bit encrypted checkout · 100% goes to {APP_NAME}</span>
                  </div>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </section>
      </div>
    </motion.div>
  );
};
