"use client"

// The language button in the header: the current language, and a menu of the others.

import { Button, Dropdown } from "@heroui/react"
import { Languages } from "lucide-react"
import { LOCALES, type LocaleCode, localeOf } from "@/lib/locales"

export function LanguageMenu({
  locale,
  label,
  hrefFor,
}: {
  readonly locale: LocaleCode
  /** What the control is, in the page's language: "Language". */
  readonly label: string
  /** The current page's address in another language. */
  readonly hrefFor: (code: LocaleCode) => string
}) {
  const current = localeOf(locale)
  return (
    <Dropdown>
      <Button
        variant="outline"
        size="sm"
        data-rounded=""
        data-variant="outline"
        aria-label={`${label}: ${current.name}`}
        className="landing-pill site-nav-language"
      >
        <Languages className="size-3.5" strokeWidth={1.5} aria-hidden="true" />
        <span className="landing-pill-label" lang={current.tag}>
          {current.short}
        </span>
      </Button>
      <Dropdown.Popover placement="bottom end" className="site-language-popover">
        <Dropdown.Menu
          aria-label={label}
          selectionMode="single"
          selectedKeys={[locale]}
          disallowEmptySelection
        >
          {LOCALES.map(({ code, tag, name }) => (
            <Dropdown.Item
              key={code}
              id={code}
              href={hrefFor(code)}
              hrefLang={tag}
              textValue={name}
              className="site-language-item"
            >
              <span lang={tag}>{name}</span>
              <Dropdown.ItemIndicator />
            </Dropdown.Item>
          ))}
        </Dropdown.Menu>
      </Dropdown.Popover>
    </Dropdown>
  )
}
