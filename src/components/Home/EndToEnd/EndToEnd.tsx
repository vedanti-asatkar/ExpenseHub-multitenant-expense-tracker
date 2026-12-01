import styles from "./EndToEnd.module.css";
import { Image } from "../../../ui/Image";

export interface EndToEndProps {
  /** Text */
  endToEnd: string;
  /** Text */
  endToEnd2: string;
}

export function EndToEnd(props: EndToEndProps) {
  return (
    <div className={styles.endToEnd}>
      <div className={styles.icon110}>
        <div className={styles.default_18}>
          <div className={styles.icon111}>
            <div className={styles.icon112}>
              <div className={styles.icon113}>
                <Image
                  className={styles.icon114}
                  src={"/assets/OXmFlFjSz1lrJp3vaL02MNthg-48ef196c4d.svg"}
                  alt={"Icon"}
                  width={9}
                  height={14}
                />
              </div>
            </div>
          </div>
          <div className={styles.defaultText5}>
            <p className={styles.endToEnd2} dir={"auto"}>
              {props.endToEnd}
            </p>
          </div>
        </div>
        <div className={styles.defaultText52}>
          <p className={styles.endToEnd3} dir={"auto"}>
            {props.endToEnd2}
          </p>
        </div>
      </div>
    </div>
  );
}
