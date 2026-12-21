/**
 * Части словаря на любом языке — для браузерного кода, которому нужен не язык страницы (язык книги или
 * сертификата) или который работает без React (client-api, dates). Модуль не тянет словари целиком:
 * каждая часть — свой маленький файл в ru/ и kk/.
 */
import type { Locale } from "../config";
import { date as kkDate, errors as kkErrors } from "./kk/basics";
import { book as kkBook } from "./kk/book";
import { card as kkGiftCard } from "./kk/gift-card";
import { share as kkLetterShare } from "./kk/letter-share";
import { orderStatus as kkOrderStatus, orderStatusDigital as kkOrderStatusDigital } from "./kk/order-status";
import { plans as kkPlans } from "./kk/plans";
import { date as kyDate, errors as kyErrors } from "./ky/basics";
import { book as kyBook } from "./ky/book";
import { card as kyGiftCard } from "./ky/gift-card";
import { share as kyLetterShare } from "./ky/letter-share";
import { orderStatus as kyOrderStatus, orderStatusDigital as kyOrderStatusDigital } from "./ky/order-status";
import { plans as kyPlans } from "./ky/plans";
import { date as uzDate, errors as uzErrors } from "./uz/basics";
import { book as uzBook } from "./uz/book";
import { card as uzGiftCard } from "./uz/gift-card";
import { share as uzLetterShare } from "./uz/letter-share";
import { orderStatus as uzOrderStatus, orderStatusDigital as uzOrderStatusDigital } from "./uz/order-status";
import { plans as uzPlans } from "./uz/plans";
import { date as enDate, errors as enErrors } from "./en/basics";
import { date as trDate, errors as trErrors } from "./tr/basics";
import { book as enBook } from "./en/book";
import { book as trBook } from "./tr/book";
import { card as enGiftCard } from "./en/gift-card";
import { card as trGiftCard } from "./tr/gift-card";
import { share as enLetterShare } from "./en/letter-share";
import { share as trLetterShare } from "./tr/letter-share";
import { orderStatus as enOrderStatus, orderStatusDigital as enOrderStatusDigital } from "./en/order-status";
import { orderStatus as trOrderStatus, orderStatusDigital as trOrderStatusDigital } from "./tr/order-status";
import { plans as enPlans } from "./en/plans";
import { plans as trPlans } from "./tr/plans";
import { date as ruDate, errors as ruErrors } from "./ru/basics";
import { book as ruBook } from "./ru/book";
import { card as ruGiftCard } from "./ru/gift-card";
import { share as ruLetterShare } from "./ru/letter-share";
import { orderStatus as ruOrderStatus, orderStatusDigital as ruOrderStatusDigital } from "./ru/order-status";
import { plans as ruPlans } from "./ru/plans";

const parts = {
  ru: { book: ruBook, errors: ruErrors, date: ruDate, giftCard: ruGiftCard, letterShare: ruLetterShare, plans: ruPlans, orderStatus: ruOrderStatus, orderStatusDigital: ruOrderStatusDigital },
  kk: { book: kkBook, errors: kkErrors, date: kkDate, giftCard: kkGiftCard, letterShare: kkLetterShare, plans: kkPlans, orderStatus: kkOrderStatus, orderStatusDigital: kkOrderStatusDigital },
  ky: { book: kyBook, errors: kyErrors, date: kyDate, giftCard: kyGiftCard, letterShare: kyLetterShare, plans: kyPlans, orderStatus: kyOrderStatus, orderStatusDigital: kyOrderStatusDigital },
  uz: { book: uzBook, errors: uzErrors, date: uzDate, giftCard: uzGiftCard, letterShare: uzLetterShare, plans: uzPlans, orderStatus: uzOrderStatus, orderStatusDigital: uzOrderStatusDigital },
  en: { book: enBook, errors: enErrors, date: enDate, giftCard: enGiftCard, letterShare: enLetterShare, plans: enPlans, orderStatus: enOrderStatus, orderStatusDigital: enOrderStatusDigital },
  tr: { book: trBook, errors: trErrors, date: trDate, giftCard: trGiftCard, letterShare: trLetterShare, plans: trPlans, orderStatus: trOrderStatus, orderStatusDigital: trOrderStatusDigital },
} satisfies Record<Locale, unknown>;

/** Подписи в самой книге: «Глава N», «Содержание», копирайт, финал — на языке книги. */
export const bookMessagesFor = (locale: Locale) => parts[locale].book;
/** Ошибки сети и запросов (common.errors). */
export const errorMessagesFor = (locale: Locale) => parts[locale].errors;
/** Дата словами (common.date). */
export const dateFor = (locale: Locale) => parts[locale].date;
/** Тексты сертификата (gift.card) — на языке, выбранном покупателем. */
export const giftCardMessagesFor = (locale: Locale) => parts[locale].giftCard;
/** Просьба написать письмо в книгу (books.letters.share) — на языке книги. */
export const letterShareFor = (locale: Locale) => parts[locale].letterShare;
/** Тарифы (common.plans) — например, на сертификате на языке покупателя. */
export const plansFor = (locale: Locale) => parts[locale].plans;
/** Статусы заказа (common.orderStatus) и оплаченной электронной версии (common.orderStatusDigital). */
export const orderStatusFor = (locale: Locale) => ({ all: parts[locale].orderStatus, digital: parts[locale].orderStatusDigital });
