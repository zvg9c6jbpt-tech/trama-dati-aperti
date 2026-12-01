# Trama Dati aperti

Un lettore di archivi di Trama: si apre un file `.sqlite` e si guardano i fondi, tutte le buste e tutte le schede, e il recap di persone e luoghi. Si legge soltanto: il file non viene mai modificato.

*A read-only viewer for Trama archives: open a `.sqlite` file and browse its funds, every box and every record, and the people and places recap. The file is never changed. Interface in Italian, with an English switch.*

## A chi serve
A chi riceve un archivio già descritto e vuole consultarlo senza poterlo rovinare: il lettore, il ricercatore, chi deve citare o riusare i dati.

## Come si usa
L'app parte vuota: nessun archivio aperto. Con «Apri un fondo» si sceglie un file `.sqlite` prodotto da [Trama Schedatore](https://github.com/zvg9c6jbpt-tech/trama-schedatore).

- Fondi. I fondi dell'archivio, con il numero di schede di ciascuno.
- Schede. Tutte le schede di un fondo, raggruppate per busta, senza limiti e senza pagine. Si cerca nel titolo, nel regesto e tra le persone; un clic apre la scheda con tutti i suoi campi.
- Recap. Persone, luoghi e inquisiti citati nel fondo; un clic su un nome mostra le sue schede.
- Esporta. Un fondo si porta fuori in Excel o in csv: l'unico file che l'app può scrivere è quello che scegli tu nel dialogo di salvataggio.

## Che cosa non fa
- Non scrive nell'archivio: il file si apre in sola lettura e le prove controllano che sia identico, byte per byte, dopo l'uso.
- Non manda dati in rete e non ha un servizio.
- Non include dati: l'app è vuota finché non apri un file tuo.

## Prove
```
npm install
npm run compila
npm run prova
```
Le prove leggono i file della pagina e la aprono in un DOM simulato, collegata alla vera sessione di lettura, con un archivio costruito dalla prova. Per avviare l'app: `npx electron .`.

## Pacchetto
`npm run pacchetto:mac` produce uno zip per Mac con Apple Silicon (senza firma). Altri sistemi non sono stati provati.

Usa [`trama-nucleo`](https://github.com/zvg9c6jbpt-tech/trama-nucleo) per l'archivio e le sue letture. Per scrivere un archivio c'è [Trama Schedatore](https://github.com/zvg9c6jbpt-tech/trama-schedatore); per solo normalizzare un foglio, [Trama Normalizzatore](https://github.com/zvg9c6jbpt-tech/trama-normalizzatore). Licenza MIT.
