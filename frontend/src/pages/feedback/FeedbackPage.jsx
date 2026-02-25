import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { notificationsAPI } from '../../api';
import {
  MessageSquare, ExternalLink, Mail, MessageCircle,
  Phone, Mic, Monitor, CheckCircle2, XCircle, Loader2,
  Info, ArrowRight,
} from 'lucide-react';

const VIBEFLOW_ADMIN_URL = import.meta.env.VITE_VIBEFLOW_FEEDBACK_ADMIN_URL || '#';

export default function FeedbackPage() {
  const { data: channelConfig, isLoading } = useQuery({
    queryKey: ['channel-config'],
    queryFn: notificationsAPI.getChannelConfig,
    retry: false,
  });

  const channels = [
    {
      key: 'email',
      label: 'Email',
      icon: Mail,
      color: 'text-blue-600',
      bg: 'bg-blue-50',
      border: 'border-blue-200',
      badgeColor: 'bg-blue-100 text-blue-700',
      provider: channelConfig?.providers?.email || 'smtp',
      configured: channelConfig?.configured?.email,
      description: 'HTML emails via SMTP, SendGrid, or AWS SES',
      envKey: 'EMAIL_PROVIDER',
    },
    {
      key: 'sms',
      label: 'SMS',
      icon: MessageCircle,
      color: 'text-green-600',
      bg: 'bg-green-50',
      border: 'border-green-200',
      badgeColor: 'bg-green-100 text-green-700',
      provider: channelConfig?.providers?.sms || 'twilio',
      configured: channelConfig?.configured?.sms,
      description: 'Text messages via Twilio, AWS SNS, or MessageBird',
      envKey: 'SMS_PROVIDER',
    },
    {
      key: 'whatsapp',
      label: 'WhatsApp',
      icon: Phone,
      color: 'text-emerald-600',
      bg: 'bg-emerald-50',
      border: 'border-emerald-200',
      badgeColor: 'bg-emerald-100 text-emerald-700',
      provider: channelConfig?.providers?.whatsapp || 'twilio',
      configured: channelConfig?.configured?.whatsapp,
      description: 'WhatsApp messages via Twilio, Meta Cloud API, or WATI',
      envKey: 'WHATSAPP_PROVIDER',
    },
    {
      key: 'voice',
      label: 'Voice Alert',
      icon: Mic,
      color: 'text-purple-600',
      bg: 'bg-purple-50',
      border: 'border-purple-200',
      badgeColor: 'bg-purple-100 text-purple-700',
      provider: 'elevenlabs',
      configured: channelConfig?.configured?.voice,
      description: 'AI-generated voice alerts via ElevenLabs (PHI auto-redacted)',
      envKey: 'ELEVENLABS_API_KEY',
    },
    {
      key: 'in_app',
      label: 'In-App',
      icon: Monitor,
      color: 'text-gray-600',
      bg: 'bg-gray-50',
      border: 'border-gray-200',
      badgeColor: 'bg-gray-100 text-gray-700',
      provider: 'built-in',
      configured: true,
      description: 'Real-time in-app notifications — always available, no config needed',
      envKey: null,
    },
  ];

  return (
    <div className="space-y-6">

      {/* ── Page Header ── */}
      <div>
        <h1 className="text-2xl font-bold text-gray-900">Patient Feedback</h1>
        <p className="text-gray-500 text-sm mt-1">
          Collect patient feedback via VibeFlow and manage notification delivery channels
        </p>
      </div>

      {/* ── VibeFlow Feedback Portal Card ── */}
      <div className="card">
        {/* Header row */}
        <div className="flex items-start gap-4">
          <div className="w-14 h-14 rounded-xl bg-gradient-to-br from-violet-500 to-purple-600
                          flex items-center justify-center flex-shrink-0 shadow-md">
            <MessageSquare size={26} className="text-white" />
          </div>
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-xl font-bold text-gray-900">Patient Feedback Portal</h2>
              <span className="text-xs bg-violet-100 text-violet-700 px-2.5 py-0.5 rounded-full font-semibold">
                Powered by VibeFlow
              </span>
            </div>
            <p className="text-gray-500 text-sm mt-1 leading-relaxed">
              The patient feedback form is built and hosted on{' '}
              <span className="font-semibold text-violet-700">VibeFlow</span> — a visual
              full-stack app builder used as part of this project. Patients receive an email
              with the feedback link and submit their ratings directly through the VibeFlow
              portal. All responses are visible in the VibeFlow admin dashboard below.
            </p>
          </div>
        </div>

        {/* Admin Dashboard button */}
        <div className="mt-6 p-5 bg-gradient-to-r from-violet-50 to-purple-50
                        border border-violet-200 rounded-xl flex items-center
                        justify-between gap-4 flex-wrap">
          <div>
            <p className="text-base font-bold text-violet-900">Feedback Admin Dashboard</p>
            <p className="text-sm text-violet-600 mt-0.5">
              View all patient ratings, comments, and submission dates
            </p>
          </div>
          <a
            href={VIBEFLOW_ADMIN_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center gap-2 bg-violet-600 hover:bg-violet-700
                       text-white px-6 py-3 rounded-xl font-semibold text-sm
                       transition-colors shadow-sm whitespace-nowrap"
          >
            <ExternalLink size={15} />
            Open in VibeFlow
          </a>
        </div>

        {/* How it works */}
        <div className="mt-4 p-4 bg-blue-50 border border-blue-200 rounded-xl">
          <div className="flex items-center gap-2 mb-3">
            <Info size={15} className="text-blue-500 flex-shrink-0" />
            <p className="text-sm font-semibold text-blue-800">How it works</p>
          </div>
          <div className="flex items-start gap-3 flex-wrap sm:flex-nowrap">
            {[
              { step: '1', label: 'Go to any patient profile' },
              { step: '2', label: 'Click "Send Feedback Link"' },
              { step: '3', label: 'Patient receives email with form link' },
              { step: '4', label: 'Patient submits rating & comment' },
              { step: '5', label: 'View responses in VibeFlow dashboard above' },
            ].map((s, i, arr) => (
              <React.Fragment key={s.step}>
                <div className="flex items-center gap-2 flex-shrink-0">
                  <span className="w-6 h-6 rounded-full bg-blue-600 text-white text-xs
                                   font-bold flex items-center justify-center flex-shrink-0">
                    {s.step}
                  </span>
                  <span className="text-xs text-blue-700 font-medium">{s.label}</span>
                </div>
                {i < arr.length - 1 && (
                  <ArrowRight size={14} className="text-blue-300 flex-shrink-0 hidden sm:block mt-1" />
                )}
              </React.Fragment>
            ))}
          </div>
        </div>
      </div>

    </div>
  );
}
