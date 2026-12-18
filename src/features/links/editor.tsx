import {
  fromDate,
  getLocalTimeZone,
  toCalendarDateTime,
  now,
  today,
  Time,
} from '@internationalized/date'
import type { DateValue, TimeValue } from '@heroui/react'
import { writeError } from '#/features/write-error'
import { useRef, useState } from 'react'
import {
  Button,
  Form,
  Calendar,
  TimeField,
  DatePicker,
  DateField,
  FieldError,
  TextArea,
  ErrorMessage,
  Label,
  Input,
  TextField,
  Switch,
  Modal,
} from '@heroui/react'
import { RefreshCw } from 'lucide-react'
import { createLink, editLink } from './links.functions'
import { linkInput, randomSlug } from './link-input'
import { readSettings } from '../settings/settings.functions'
import type { Item } from './links'

export function Toggle({
  name,
  label,
  on,
}: {
  name: string
  label: string
  on: boolean
}) {
  return (
    <Switch name={name} defaultSelected={on}>
      <Switch.Control>
        <Switch.Thumb />
      </Switch.Control>
      <Switch.Content>
        <Label>{label}</Label>
      </Switch.Content>
    </Switch>
  )
}
export function Editor({
  item,
  close,
  saved,
}: {
  item: Item | undefined
  close: () => void
  saved: (message?: string) => void
}) {
  const [slug, setSlug] = useState(item?.slug ?? '')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const zone = getLocalTimeZone()
  const pendingDay = useRef<DateValue | null>(null)
  const dateGroup = useRef<HTMLDivElement>(null)
  const [centerCalendar, setCenterCalendar] = useState(false)
  const [pickerKey, resetPicker] = useState(0)
  const [expiry, setExpiry] = useState<DateValue | null>(() =>
    item?.expiresAt ? toCalendarDateTime(fromDate(item.expiresAt, zone)) : null,
  )
  const [remove, setRemove] = useState(false)
  return (
    <Form
      className="editor"
      onSubmit={async (e) => {
        e.preventDefault()
        const data = new FormData(e.currentTarget)
        const value = (k: string) => String(data.get(k) ?? '')
        const input = linkInput.safeParse({
          slug,
          url: value('url').trim(),
          comment: value('comment').trim() || null,
          password: data.has('remove') ? null : value('password') || undefined,
          expiresAt: expiry?.toDate(zone) ?? null,
          confirm: data.has('confirm'),
          cloaking: data.has('cloaking'),
          forwardQuery: data.has('forwardQuery'),
        })
        if (!input.success) {
          setError(
            input.error.issues[0]?.path[0] === 'slug'
              ? '短码只能使用字母和数字，且不能使用保留词。'
              : input.error.issues[0]?.path[0] === 'expiresAt'
                ? '过期时间必须晚于当前时间。'
                : '请输入有效的 HTTP 或 HTTPS 地址。',
          )
          return
        }
        setBusy(true)
        try {
          const result = item
            ? await editLink({ data: { id: item.id, link: input.data } })
            : await createLink({ data: input.data })
          if (!('error' in result)) saved()
          else setError(writeError(result.error))
        } catch {
          setError('保存失败，请重试。')
        } finally {
          setBusy(false)
        }
      }}
    >
      <Modal.Body>
        <TextField
          name="url"
          type="url"
          defaultValue={item?.url ?? ''}
          isRequired
        >
          <Label>目标地址</Label>
          <Input placeholder="https://example.com" maxLength={2048} />
          <FieldError />
        </TextField>
        <TextField value={slug} onChange={setSlug}>
          <Label>短链名称</Label>
          <div className="actions">
            <Input
              className="flex-1"
              placeholder="留空随机生成"
              maxLength={64}
            />
            <Button
              type="button"
              isIconOnly
              variant="outline"
              aria-label="随机生成"
              onPress={async () => {
                try {
                  setSlug(randomSlug((await readSettings()).link.slugLength))
                } catch {
                  setError('读取设置失败')
                }
              }}
            >
              <RefreshCw />
            </Button>
          </div>
        </TextField>
        <TextField name="comment" defaultValue={item?.comment ?? ''}>
          <Label>备注</Label>
          <TextArea rows={2} placeholder="可选，方便以后查找" />
        </TextField>

        <DatePicker
          key={pickerKey}
          onOpenChange={(open) => {
            if (!open) {
              if (pendingDay.current)
                setExpiry(
                  toCalendarDateTime(pendingDay.current, new Time(0, 0)),
                )
              pendingDay.current = null
              return
            }
            const rect = dateGroup.current?.getBoundingClientRect()
            if (rect)
              setCenterCalendar(
                Math.max(rect.top, window.innerHeight - rect.bottom) < 480,
              )
          }}
          placeholderValue={toCalendarDateTime(today(zone), new Time(0, 0))}
          value={expiry}
          onChange={(value) => {
            pendingDay.current = null
            setExpiry(value)
          }}
          granularity="minute"
          hourCycle={12}
          hideTimeZone
          shouldForceLeadingZeros
          shouldCloseOnSelect={false}
          minValue={toCalendarDateTime(now(zone))}
        >
          {({ state }) => (
            <>
              <Label>过期时间</Label>
              <DateField.Group ref={dateGroup} fullWidth>
                <DateField.Input>
                  {(segment) => <DateField.Segment segment={segment} />}
                </DateField.Input>
                <DateField.Suffix>
                  <DatePicker.Trigger aria-label="选择日期">
                    <DatePicker.TriggerIndicator />
                  </DatePicker.Trigger>
                </DateField.Suffix>
              </DateField.Group>
              <DatePicker.Popover
                className={
                  centerCalendar
                    ? 'expiry-centered flex flex-col gap-3'
                    : 'flex flex-col gap-3'
                }
              >
                <Calendar
                  aria-label="选择到期日期"
                  onChange={(day) => {
                    pendingDay.current = state.timeValue ? null : day
                  }}
                >
                  <Calendar.Header>
                    <Calendar.YearPickerTrigger>
                      <Calendar.YearPickerTriggerHeading />
                      <Calendar.YearPickerTriggerIndicator />
                    </Calendar.YearPickerTrigger>
                    <Calendar.NavButton slot="previous" />
                    <Calendar.NavButton slot="next" />
                  </Calendar.Header>
                  <Calendar.Grid>
                    <Calendar.GridHeader>
                      {(day) => (
                        <Calendar.HeaderCell>{day}</Calendar.HeaderCell>
                      )}
                    </Calendar.GridHeader>
                    <Calendar.GridBody>
                      {(date) => <Calendar.Cell date={date} />}
                    </Calendar.GridBody>
                  </Calendar.Grid>
                  <Calendar.YearPickerGrid>
                    <Calendar.YearPickerGridBody>
                      {({ year }) => <Calendar.YearPickerCell year={year} />}
                    </Calendar.YearPickerGridBody>
                  </Calendar.YearPickerGrid>
                </Calendar>
                <div className="flex items-center justify-between">
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    onPress={() => {
                      pendingDay.current = null
                      resetPicker((key) => key + 1)
                      setExpiry(null)
                      state.close()
                    }}
                  >
                    清除
                  </Button>
                  <TimeField
                    aria-label="时间"
                    granularity="minute"
                    hideTimeZone
                    hourCycle={12}
                    shouldForceLeadingZeros
                    value={state.timeValue}
                    onChange={(value) => state.setTimeValue(value as TimeValue)}
                  >
                    <TimeField.Group variant="secondary">
                      <TimeField.Input>
                        {(segment) => <TimeField.Segment segment={segment} />}
                      </TimeField.Input>
                    </TimeField.Group>
                  </TimeField>
                </div>
              </DatePicker.Popover>
              <FieldError />
            </>
          )}
        </DatePicker>
        <TextField name="password" isDisabled={remove}>
          <Label>访问密码</Label>
          <Input
            type="password"
            autoComplete="new-password"
            placeholder={item?.hasPassword ? '留空保留现有密码' : '不设置密码'}
          />
        </TextField>
        {item?.hasPassword && (
          <Switch name="remove" isSelected={remove} onChange={setRemove}>
            <Switch.Control>
              <Switch.Thumb />
            </Switch.Control>
            <Switch.Content>
              <Label>移除现有密码</Label>
            </Switch.Content>
          </Switch>
        )}
        <div className="options">
          <Toggle name="confirm" label="跳转前确认" on={!!item?.confirm} />
          <Toggle name="cloaking" label="遮蔽跳转" on={!!item?.cloaking} />
          <Toggle
            name="forwardQuery"
            label="透传查询参数"
            on={!!item?.forwardQuery}
          />
        </div>
        {error && <ErrorMessage role="alert">{error}</ErrorMessage>}
      </Modal.Body>
      <Modal.Footer>
        <Button
          type="button"
          variant="outline"
          isDisabled={busy}
          onPress={close}
        >
          取消
        </Button>
        <Button type="submit" isPending={busy}>
          保存
        </Button>
      </Modal.Footer>
    </Form>
  )
}
