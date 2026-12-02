export const catalog = [
  { slug: 'correction', title: 'Коррекция', description: 'Оформление контура и коррекция формы бровей.' },
  { slug: 'lamination', title: 'Ламинирование', description: 'Укладка волосков с учётом направления их роста.' },
  { slug: 'dye', title: 'Окрашивание краской', description: 'Подбор оттенка и окрашивание бровей краской.' },
  { slug: 'henna', title: 'Окрашивание хной', description: 'Подбор оттенка и окрашивание бровей хной.' },
]
export const statuses = { pending: 'Ожидает подтверждения мастером', confirmed: 'Подтверждена', rejected: 'Отклонена', cancelled: 'Отменена', expired: 'Срок подтверждения истёк', completed: 'Визит завершён', no_show: 'Неявка' }
export const money = minor => new Intl.NumberFormat('ru-RU', {style:'currency',currency:'RUB'}).format(minor / 100)
export const visitTime = value => new Intl.DateTimeFormat('ru-RU', {dateStyle:'long',timeStyle:'short',timeZone:'Europe/Moscow'}).format(new Date(value))
export const escape = value => String(value ?? '').replace(/[&<>"']/g, character => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[character]))

