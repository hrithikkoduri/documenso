import { msg } from '@lingui/core/macro';
import { useLingui } from '@lingui/react';
import { Eye, EyeOff } from 'lucide-react';
import * as React from 'react';

import { cn } from '../lib/utils';
import { Button } from './button';
import type { InputProps } from './input';
import { Input } from './input';

const PasswordInput = React.forwardRef<HTMLInputElement, Omit<InputProps, 'type'>>(({ className, ...props }, ref) => {
  const { _ } = useLingui();
  const [showPassword, setShowPassword] = React.useState(false);

  return (
    <div className="relative">
      <Input
        type={showPassword ? 'text' : 'password'}
        className={cn('pr-12 sm:pr-36', className)}
        ref={ref}
        {...props}
      />

      <Button
        variant="ghost"
        size="sm"
        type="button"
        aria-label={_(msg`Show password`)}
        aria-pressed={showPassword}
        className="absolute top-1/2 right-1 h-8 -translate-y-1/2 gap-1.5 px-2 text-muted-foreground hover:text-foreground"
        onClick={() => setShowPassword((show) => !show)}
      >
        {showPassword ? <EyeOff aria-hidden className="h-4 w-4" /> : <Eye aria-hidden className="h-4 w-4" />}
        <span aria-hidden className="hidden sm:inline">
          {showPassword ? _(msg`Hide password`) : _(msg`Show password`)}
        </span>
      </Button>
    </div>
  );
});

PasswordInput.displayName = 'PasswordInput';

export { PasswordInput };
