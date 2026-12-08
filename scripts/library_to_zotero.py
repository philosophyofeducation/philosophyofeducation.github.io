"""Turn the Library tab of the "Research Brain – Zotero Highlights" sheet into data/zotero.json.

Usage: python3 scripts/library_to_zotero.py <library.csv or values.json>
The input is the tab exported as CSV, or the Sheets API values JSON ({"values": [[...], ...]}).
"""
import csv, json, sys, datetime

def rows(path):
    if path.endswith('.json'):
        return json.load(open(path))['values']
    return list(csv.reader(open(path, encoding='utf-8')))

def main(path):
    v = rows(path)
    head = v[0]
    items = []
    for r in v[1:]:
        r = r + [''] * (len(head) - len(r))
        d = dict(zip(head, r))
        if not d['Key']:
            continue
        items.append({
            'key': d['Key'], 'title': d['Title'].replace('  ', ' ').strip(), 'authors': d['Authors'],
            'year': d['Year'], 'type': d['Type'], 'venue': d['Published in'],
            'collections': [c for c in d['Collections'].split('; ') if c],
            'tags': [t for t in d['Tags'].split('; ') if t],
            'added': d['Added'], 'first': d['First highlight'], 'last': d['Last highlight'],
            'n': int(d['Highlights'] or 0), 'status': d['Status'] or 'to-read',
            'att': d['Attachment key'], 'link': d['Link'],
        })
    try:
        F = json.load(open('data/fields.json'))
    except FileNotFoundError:
        F = {'items': {}, 'order': []}
    try:
        R = json.load(open('data/readdays.json'))['items']
    except FileNotFoundError:
        R = {}
    for it in items:
        it['fields'] = F['items'].get(it['key'], [])
        days = sorted(set(R.get(it['key'], [])))
        if days:
            it['days'] = days
            it['first'], it['last'] = days[0], days[-1]
    out = {'fieldOrder': F.get('order', []), 'updated': datetime.date.today().isoformat(), 'source': 'Zotero via the Research Brain sheet', 'items': items}
    json.dump(out, open('data/zotero.json', 'w'), ensure_ascii=False, indent=1)
    print(len(items), 'items')

if __name__ == '__main__':
    main(sys.argv[1])
