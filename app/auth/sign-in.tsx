// THIN UI — wiring lives in src/screens/auth/useSignIn.ts.
import React from 'react';
import { View, Text, Pressable } from 'react-native';
import { useTranslation } from 'react-i18next';
import { LogIn, MessageCircle } from 'lucide-react-native';
import { useTheme } from '@/theme/ThemeContext';
import { AuthShell, PasswordField } from '@/components/AuthShell';
import { CountryPhoneField } from '@/components/CountryPhoneField';
import { OtpCodeStep } from '@/components/OtpCodeStep';
import { PrimaryButton } from '@/components/PrimaryButton';
import { useSignIn } from '@/screens/auth/useSignIn';

function PhoneLabel() {
  const t = useTheme();
  const { t: tr } = useTranslation();
  return (
    <Text style={{ fontSize: 11, fontWeight: '700', color: t.fgMuted, textTransform: 'uppercase', letterSpacing: 0.4 }}>
      {tr('auth.phoneNumber')}
    </Text>
  );
}

export default function SignIn() {
  const t = useTheme();
  const { t: tr } = useTranslation();
  const vm = useSignIn();

  return (
    <AuthShell title={tr('auth.continueTitle')} subtitle={tr('auth.continueSubtitle')}>
      {vm.method === 'otp' ? (
        vm.otpStep === 'phone' ? (
          <>
            <View style={{ gap: 6 }}>
              <PhoneLabel />
              <CountryPhoneField onChange={vm.setPhone} value={vm.phone} />
            </View>
            {/* Says out loud that this one button covers both cases, so nobody
                goes hunting for a separate "create account". */}
            <Text style={{ fontSize: 12, color: t.fgMuted }}>{tr('auth.oneDoorHint')}</Text>
            {vm.error && <Text style={{ fontSize: 12, color: t.danger }}>{vm.error}</Text>}
            <PrimaryButton
              label={vm.busy ? tr('auth.sending') : tr('auth.continueCta')}
              icon={<MessageCircle size={16} color={t.onPrimary} strokeWidth={2.2} />}
              onPress={vm.onSendCode}
              loading={vm.busy}
            />
          </>
        ) : (
          <OtpCodeStep
            phone={vm.phone}
            code={vm.code}
            onChangeCode={vm.setCode}
            focusSignal={vm.focusSignal}
            maybeSent={vm.maybeSent}
            resendIn={vm.resendIn}
            expiresIn={vm.expiresIn}
            canResend={vm.canResend}
            canRetry={vm.canRetry}
            busy={vm.busy}
            error={vm.error}
            busyLabel={tr('auth.verifying')}
            onRetry={vm.onRetryVerify}
            onBack={vm.backToPhone}
            backLabel={tr('auth.changeNumber')}
            onResend={vm.onResend}
          />
        )
      ) : (
        <>
          <View style={{ gap: 6 }}>
            <PhoneLabel />
            <CountryPhoneField onChange={vm.setPhone} value={vm.phone} />
          </View>
          <PasswordField
            label={tr('auth.password')}
            value={vm.password}
            onChangeText={vm.setPassword}
            placeholder={tr('auth.passwordPlaceholder')}
          />
          {vm.error && <Text style={{ fontSize: 12, color: t.danger }}>{vm.error}</Text>}
          <PrimaryButton
            label={vm.busy ? tr('auth.signingIn') : tr('common.signIn')}
            icon={<LogIn size={16} color={t.onPrimary} strokeWidth={2.2} />}
            onPress={vm.onPasswordSignIn}
            loading={vm.busy}
          />
        </>
      )}

      {/* Outside the method branches: this is also how a WhatsApp-only account SETS
          a first password, so it must not be reachable only from the password tab. */}
      {!(vm.method === 'otp' && vm.otpStep === 'code') && (
        <Pressable onPress={vm.goForgot} hitSlop={8} accessibilityRole="button" style={{ alignSelf: 'flex-end' }}>
          <Text style={{ fontSize: 12, color: t.primary, fontWeight: '700' }}>{tr('auth.forgotPassword')}</Text>
        </Pressable>
      )}

      {/* Password is no longer a peer of the code — it is a quiet fallback for
          accounts that already set one. Hidden mid-code-entry. */}
      {!(vm.method === 'otp' && vm.otpStep === 'code') && (
        <Pressable
          onPress={() => vm.onChangeMethod(vm.method === 'otp' ? 'password' : 'otp')}
          hitSlop={8}
          accessibilityRole="button"
          style={{ alignSelf: 'center', marginTop: 4 }}
        >
          <Text style={{ fontSize: 13, color: t.fgMuted, fontWeight: '600' }}>
            {vm.method === 'otp' ? tr('auth.usePasswordInstead') : tr('auth.useCodeInstead')}
          </Text>
        </Pressable>
      )}
    </AuthShell>
  );
}
