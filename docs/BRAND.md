# Brand kit

Written before any screen code, and brought up to date after three design reviews. The screens take every colour, size and font from `web/src/brand/tokens.css`.

## The idea

A pat on the back comes from behind. You feel it, and you do not see the hand. That is also how the product works: your teammates thank you with points, you get the result, and nobody shows you who gave what.

So everyone in Backpat is drawn **from behind**. We never draw a face. Points are red hand prints on somebody's jumper. When a ballot is sealed the prints vanish. On payday they land on your own back.

## Art style

Screen print on paper. Flat shapes, few inks, and small specks where the ink did not take. All of it is drawn in code for this project (`web/src/art`). There are no stock pictures and no generated images.

## Mark

One hand print. It works at 16px and it is the same hand that lands on the jumpers. Files: `web/public/mark.svg` and `web/public/favicon.svg`.

## Colour

| Number | Name | Value | Used for |
|---|---|---|---|
| 001 | Marigold | `#FFC53D` | The room the team sits in. Top and foot of the page |
| 002 | Paper | `#FFF8EA` | The bench, panels and reading sections |
| 003 | Aubergine | `#2A1420` | Text, buttons, the one dark band, the refused peek and the table while it shows what the chain sees |
| 004 | Hand red | `#E5402A` | Hand prints, the filled part of a slider and the edge of an error. Never a button, never small text |

The jumpers add pale blue, cream, mint, pink and lilac grey. Those five exist only inside the drawings. Envelopes are the same pale blue, for sealed ballots and pay packets.

Aubergine on marigold has a contrast of 10.9 to 1 and on paper 16.3 to 1. Second text is aubergine at 74%.

## Type

* **Gabarito**, weight 500 for headings, names and numbers, 400 for text. It is round and friendly, but its digits stay clear.
* **Spline Sans Mono**, only for what a machine wrote: addresses and sealed values.

Both are open fonts (SIL OFL) and ship with the app.

## Shape and movement

* Buttons are round and 48px tall, 40px in the top bar. Text is 17px and never below 13px. Panels have a 20px radius. No shadows, because print has none.
* Bubbles say one short thing about a ballot. A tail means it is done. A dot means the person is still thinking.
* The switch turns the table dark and swaps points for codes. Codes are always real ones, read from the contract.
* A hand lands in 180 milliseconds. Nothing loops except the hand that pats while you wait. With reduced motion turned on, nothing moves.

## Words

Say it the way a teammate would. Short sentences. Pats, hands and ballots, not "allocations". Say test money every time money is shown.
