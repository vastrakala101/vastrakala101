# Vastrakala orders

A phone-friendly app for taking orders, tracking them, recording purchases and seeing how each month went. The app is hosted on GitHub Pages. All data is kept in your own Google Sheet.

Do the setup on a computer. Parts 1 and 2 are done once; part 3 once per phone.

## 1. Prepare the Google Sheet

Use the Google account that belongs to the business, because the sheet will hold customer names, phone numbers and addresses.

1. Create a blank sheet at <https://sheets.new> and name it `Vastrakala`.
2. Open **Extensions > Apps Script**. Delete what is in the editor, paste in everything from `google-apps-script/Code.gs`, and save.
3. Go back to the sheet and reload the page. After a few seconds a **Vastrakala** menu appears next to Help.
4. Choose **Vastrakala > Set up / change passcode**. Google asks for permission the first time. It may say the app is not verified, because you wrote it yourself: choose **Advanced**, then **Go to (project name)**, then **Allow**. If the passcode box does not open afterwards, choose the menu item again.
5. Type a passcode of at least 8 characters. The **Orders**, **Customers**, **Purchases** and **Vendors** tabs are created.
   Then choose **Vastrakala > Allow photos** once.
6. In the Apps Script tab, choose **Deploy > New deployment**. Click the gear and pick **Web app**, then set:
   - Execute as: **Me**
   - Who has access: **Anyone**
7. Click **Deploy** and copy the **Web app URL**. It ends with `/exec`.

"Anyone" only means the address can be reached without a Google login. Nothing is read or saved without your passcode.

## 2. Put the app on GitHub

1. Create a repository at <https://github.com/new>, for example `vastrakala`. Make it **Public**; free GitHub accounts need that for Pages.
2. Choose **uploading an existing file** and drag in: `index.html`, `style.css`, `sw.js`, `manifest.webmanifest`, `README.md`, and the folders `js`, `icons` and `google-apps-script`. Click **Commit changes**. To update the app later, upload the changed files the same way.
3. Open **Settings > Pages**. Under **Branch** pick `main` and `/ (root)`, then **Save**.
4. After a minute or two the app is live at `https://YOUR-USERNAME.github.io/REPOSITORY-NAME/`. This shop's app is at <https://vastrakala101.github.io/vastrakala101/>.

The repository is public, so never put your passcode, web app URL or customer data in it. The app does not need them there: you type them on the phone.

## 3. Connect each phone

1. Open the app address on the phone.
2. Enter the web app URL and the passcode, then tap **Connect**. Sending yourself the URL in a message makes this easier.
3. Add it to the home screen. Android Chrome: menu > **Add to Home screen**. iPhone Safari: Share > **Add to Home Screen**.

## How the numbers work

| Figure | Meaning |
|---|---|
| Total sales | Total amount of orders placed in the month, without delivery charges. Cancelled and returned orders are left out. |
| Total purchases | Everything you entered under Purchases for the month. |
| Left over | Total sales minus total purchases. |
| Balance due | Total amount + delivery charge - advance - balance received. |

Sales count from the order date, even if the customer has not paid yet. The dashboard shows what is still to be collected.

## Customers

Every customer gets a permanent ID such as `VC-0001` with their first order. The same mobile number and the same name means the same customer; `+977 98...` and `98...` count as the same number. The same number with a different name becomes a separate customer, because families often share a phone.

- **Taking an order:** search by name, number or ID and tap the customer, or type a known number. Their details fill in by themselves.
- **Frequent customer:** the label appears after 3 orders. Cancelled and returned orders do not count.
- **Notes:** keep colours, fabrics and other preferences on the customer page. They are shown while you take the next order.
- **Changed details:** a new order updates the customer's phone, address and other details.
- **Older orders:** they get customer IDs automatically the first time the app refreshes.

## Sizes for tailoring

Sizes can be entered while taking an order, or on the customer page with **Edit customer**. One customer can have sizes for several people, for example `Self` and a daughter's name.

- When a returning customer is chosen, tap a name under **Use saved sizes for**. If only one person is on file, the sizes fill in by themselves.
- Each order keeps the sizes it was made with. The customer page always has the latest ones, with the date they were measured.
- Changing inch to cm only changes the label; it does not convert the numbers.

## Vendors and sample photos

Every vendor gets a permanent ID such as `VN-0001` with the first purchase from them. Vendors are recognised by name, so pick the suggestion while typing instead of spelling the name differently. To correct a name, use **Edit vendor**; past purchases follow.

- **Purchases > Vendors** lists where you spent most. A vendor's page shows what you bought, how much, and every sample photo.
- **Photos:** add up to 5 to an order, a purchase or a vendor, from the camera or the gallery. They are made smaller before they are sent.
- **Where photos are kept:** in the folder `Vastrakala photos` in your Google Drive. The folder is private; the app shows photos only with your passcode. Do not move files out of that folder.
- **Deleting** a photo, or an order or purchase with photos, moves the files to the Drive bin, where you can restore them for 30 days.

## AD and BS dates

The **AD / BS** switch at the top changes the whole app: in BS, the monthly overview runs from the first to the last day of the Nepali month. Each phone remembers its own choice. Forms show both calendars, and filling in one fills in the other.

The Google Sheet always stores AD dates, so type AD dates (`2026-12-30`) if you add rows there.

**Check once a year:** BS month lengths are listed in `js/calendar.js`. They are reliable up to the end of 2083 BS (13 April 2027). For 2084 onward, published tables disagree, so compare the list with the official calendar and correct the line for that year if needed. A wrong line can put an order in the neighbouring BS month; the stored AD date is not affected as long as it was picked in the AD box.

## Good to know

- **Editing the sheet directly is fine.** You can paste old orders in; the app gives them an order number when it next refreshes. Do not rename the column headings or change the ID column.
- **No internet:** you can look at the last saved copy but not save. A half-written new order stays on the phone until you save it or close the app, but photos added to it are not kept if you leave the form.
- **Two phones:** each one updates when you open the app or tap the refresh button.
- **Lost phone:** change the passcode from the Vastrakala menu in the sheet. The old one stops working at once, but the copy already on that phone stays there.
- **To change the passcode on your phone:** Settings > Disconnect this phone, then connect again.
- **If `Code.gs` changes later:** paste the new version and save. Reload the sheet and choose **Vastrakala > Allow photos** (Google may ask for permission again). Then **Deploy > Manage deployments > Edit (pencil) > Version: New version > Deploy**. This keeps the same URL.
