import styles from "./Icon2.module.css";
import { Image } from "../../../ui/Image";

export interface Icon2Props {
  /** Text */
  connectUpTo: string;
}

export function Icon2(props: Icon2Props) {
  return (
    <div className={styles.icon283}>
      <div className={styles.default_32}>
        <div className={styles.icon284}>
          <div className={styles.icon285}>
            <div className={styles.icon286}>
              <Image
                className={styles.icon287}
                src={"/assets/5qbimdlaVq6A7LLm15aiqqrGNMQ-504ea4587e.svg"}
                alt={"Icon"}
                width={7}
                height={10}
              />
            </div>
          </div>
        </div>
        <div className={styles.defaultText9}>
          <p className={styles.connectUpTo} dir={"auto"}>
            {props.connectUpTo}
          </p>
        </div>
      </div>
    </div>
  );
}
