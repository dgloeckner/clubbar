import { expect, type Locator, type Page, type Response } from '@playwright/test'

/**
 * The shared desktop filter bar (admin-frontend `FilterBar`, #1102), as every
 * list page's page object drives it.
 *
 * Test ids, given the bar's own (`members-filter`, `journal-filter`, …):
 *   `<bar>-<filter>`                 the select button; `data-value` is its value
 *   `<bar>-<filter>-option-<value>`  an option in its list
 *   `<bar>-<filter>-clear`           the in-place clear, only while set
 *   `<bar>-<filter>-from` / `-to`    Date Fields of "Eigener Zeitraum"
 *   `<bar>-reset`, `<bar>-count`     "Zurücksetzen" and the result count
 */
export class FilterBarControl {
  constructor(
    private readonly page: Page,
    private readonly barTestId: string
  ) {}

  button(filterId: string): Locator {
    return this.page.getByTestId(`${this.barTestId}-${filterId}`)
  }

  option(filterId: string, value: string): Locator {
    return this.page.getByTestId(`${this.barTestId}-${filterId}-option-${value}`)
  }

  clearButton(filterId: string): Locator {
    return this.page.getByTestId(`${this.barTestId}-${filterId}-clear`)
  }

  resetButton(): Locator {
    return this.page.getByTestId(`${this.barTestId}-reset`)
  }

  count(): Locator {
    return this.page.getByTestId(`${this.barTestId}-count`)
  }

  /**
   * Pick a value and wait for the list request it causes. Returns without a
   * click (and without a wait that would never resolve) when the filter
   * already shows the value. `isResponse` narrows which response counts.
   */
  async pick(filterId: string, value: string, isResponse: (response: Response) => boolean) {
    const button = this.button(filterId)
    await expect(button).toBeVisible()
    if ((await button.getAttribute('data-value')) === value) return
    await button.click()
    const response = this.page.waitForResponse((resp) => resp.status() === 200 && isResponse(resp))
    await this.option(filterId, value).click()
    await response
    await expect(button).toHaveAttribute('data-value', value)
  }

  /**
   * Open a date-range filter on "Eigener Zeitraum" and leave its list open, so
   * the two Date Fields can be filled. Picking it sends no new request when
   * the dates do not change, hence no response wait here.
   */
  async openCustomRange(filterId: string) {
    const button = this.button(filterId)
    if ((await button.getAttribute('aria-expanded')) !== 'true') await button.click()
    if ((await button.getAttribute('data-value')) !== 'custom') await this.option(filterId, 'custom').click()
    await expect(this.rangeField(filterId, 'from')).toBeVisible()
  }

  rangeField(filterId: string, edge: 'from' | 'to'): Locator {
    return this.page.getByTestId(`${this.barTestId}-${filterId}-${edge}`)
  }

  async expectValue(filterId: string, value: string) {
    await expect(this.button(filterId)).toHaveAttribute('data-value', value)
  }

  async expectSet(filterId: string, set: boolean) {
    await expect(this.button(filterId)).toHaveAttribute('data-set', set ? 'true' : 'false')
  }
}
