import styles from "./Nav.module.css";
import { Image } from "../../../ui/Image";
import Link from "next/link";
export function Nav() {
  return (
    <nav className={styles.nav}>
      <div className={styles.brand}>
        <div className={styles.brand2}>
          <div className={styles.left}>
            <Link href={"/"} className={styles.brandLogo} data-framer-page-link-current={"true"}>
              <div className={styles.brand3}>
                <Image
                  className={styles.brand4}
                  src={"/assets/YRLlnG3joxHrTMikBU58pHjeOA-927c0a26eb.svg"}
                  alt={"Brand"}
                  width={122}
                  height={30}
                  srcSet={
                    "/assets/YRLlnG3joxHrTMikBU58pHjeOA-5f08cd4627.svg 122w, /assets/YRLlnG3joxHrTMikBU58pHjeOA-5d1e431ff8.svg 244w"
                  }
                  sizes={"(max-width: 122px) 100vw, 122px"}
                  priority
                />
              </div>
            </Link>
          </div>
          <div className={styles.home22}>
            <nav className={styles.default_5} data-highlight={"true"} tabIndex={0}>
              <div className={styles.home23}>
                <Link
                  href={"/home-2"}
                  className={styles.default_}
                  data-highlight={"true"}
                  tabIndex={0}
                  data-framecoded-trigger={"h115rsun"}
                  data-framecoded-state={"h115rsunsroot"}
                >
                  <div className={styles.home24}>
                    <p
                      className={styles.home25}
                      dir={"auto"}
                      data-framecoded-state={"h115rsuns0_0"}
                    >
                      Home
                    </p>
                  </div>
                </Link>
              </div>
              <div className={styles.features2}>
                <Link
                  href={"/features"}
                  className={styles.default_2}
                  data-highlight={"true"}
                  tabIndex={0}
                  data-framecoded-trigger={"h1mzloh8"}
                  data-framecoded-state={"h1mzloh8sroot"}
                >
                  <div className={styles.features3}>
                    <p
                      className={styles.features4}
                      dir={"auto"}
                      data-framecoded-state={"h1mzloh8s0_0"}
                    >
                      Features
                    </p>
                  </div>
                </Link>
              </div>
              <div className={styles.pricing2}>
                <Link
                  href={"/pricing"}
                  className={styles.default_3}
                  data-highlight={"true"}
                  tabIndex={0}
                  data-framecoded-trigger={"hgdaz3b"}
                  data-framecoded-state={"hgdaz3bsroot"}
                >
                  <div className={styles.pricing3}>
                    <p
                      className={styles.pricing4}
                      dir={"auto"}
                      data-framecoded-state={"hgdaz3bs0_0"}
                    >
                      Pricing
                    </p>
                  </div>
                </Link>
              </div>
              <div className={styles.blog}>
                <Link
                  href={"/blog"}
                  className={styles.default_4}
                  data-highlight={"true"}
                  tabIndex={0}
                  data-framecoded-trigger={"h1ibx2z7"}
                  data-framecoded-state={"h1ibx2z7sroot"}
                >
                  <div className={styles.blog2}>
                    <p className={styles.blog3} dir={"auto"} data-framecoded-state={"h1ibx2z7s0_0"}>
                      Blog
                    </p>
                  </div>
                </Link>
              </div>
            </nav>
          </div>
          <div className={styles.right}>
            <div className={styles.tryItFree}>
              <Link
                href={"/contact"}
                className={styles.navButton}
                data-border={"true"}
                data-highlight={"true"}
                tabIndex={0}
                data-framecoded-trigger={"h1pi8mbh"}
              >
                <div
                  className={styles.icon}
                  data-border={"true"}
                  data-framecoded-state={"h1pi8mbhs0"}
                >
                  <div
                    className={styles.icon2}
                    data-framecoded-state={"h1pi8mbhs0_0"}
                    data-framecoded-motion={"rp"}
                  >
                    <div className={styles.icon3}>
                      <div className={styles.icon4}>
                        <Image
                          className={styles.icon5}
                          src={"/assets/RXZaWpPO8xqy7UXViVlRYw1NH14-53afde291f.svg"}
                          alt={"Icon"}
                          width={13}
                          height={9}
                        />
                      </div>
                    </div>
                  </div>
                  <div className={styles.defaultTitle} data-framecoded-state={"h1pi8mbhs0_1"}>
                    <p className={styles.tryItFree2} dir={"auto"}>
                      Try it free
                    </p>
                  </div>
                  <div className={styles.icon6} data-framecoded-state={"h1pi8mbhs0_2"}>
                    <div className={styles.icon7}>
                      <div className={styles.icon8}>
                        <Image
                          className={styles.icon9}
                          src={"/assets/RXZaWpPO8xqy7UXViVlRYw1NH14-53afde291f.svg"}
                          alt={"Icon"}
                          width={13}
                          height={9}
                        />
                      </div>
                    </div>
                  </div>
                </div>
              </Link>
            </div>
            <div className={styles.menuButton} data-highlight={"true"} tabIndex={0}>
              <div className={styles.divider}></div>
              <div className={styles.divider2}></div>
            </div>
          </div>
        </div>
      </div>
      <div className={styles.overlay}></div>
    </nav>
  );
}
