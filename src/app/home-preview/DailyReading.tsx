import styles from './preview.module.css';
import { fixedSentence } from './sentences';

export default function DailyReading() {
  return (
    <div className={styles.reading}>
      <figure>
        <figcaption>오늘의 한 문장</figcaption>
        <p>{fixedSentence}</p>
      </figure>
    </div>
  );
}
