import styles from "./Icon3.module.css";
import { Image } from "../../../ui/Image";

export interface Icon3Props {
  /** Text */
  unlimitedAccountConnections: string;
}

export function Icon3(props: Icon3Props) {
  return (
    <div className={styles.icon313}>
      <div className={styles.default_39}>
        <div className={styles.icon314}>
          <div className={styles.icon315}>
            <div className={styles.icon316}>
              <Image
                className={styles.icon317}
                src={"/assets/5qbimdlaVq6A7LLm15aiqqrGNMQ-504ea4587e.svg"}
                alt={"Icon"}
                width={7}
                height={10}
              />
            </div>
          </div>
        </div>
        <div className={styles.defaultText15}>
          <p className={styles.unlimitedAccountConnections} dir={"auto"}>
            {props.unlimitedAccountConnections}
          </p>
        </div>
      </div>
    </div>
  );
}
