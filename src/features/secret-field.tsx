import { Input, Label, TextField } from '@heroui/react'
import { useState } from 'react'

export function SecretField({
  name,
  label,
  mask,
  placeholder = '',
}: {
  name: string
  label: string
  mask: string
  placeholder?: string
}) {
  const [value, setValue] = useState(mask)
  const unchanged = !!mask && value === mask
  return (
    <TextField name={name} value={value} onChange={setValue}>
      <Label>{label}</Label>
      <Input
        type={unchanged ? 'text' : 'password'}
        autoComplete="new-password"
        spellCheck={false}
        placeholder={placeholder}
        onFocus={(e) => {
          if (unchanged) e.target.select()
        }}
      />
    </TextField>
  )
}
